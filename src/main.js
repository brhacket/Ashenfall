import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { SSAOPassCustom } from './ssao.js';
import { makeBlobTexture, GradeShader, SwordTrail } from './fx.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TEX } from './textures.js';
import SFX from './audio.js';
import { buildWorld, BONFIRE_POS, SPAWN_POS, ARENA_LIM, FALLEN_POS } from './world.js';
import { makeHumanoid, animateHumanoid, resetRigVisual, STRIKE_AT } from './humanoid.js';
import './style.css';

/* ================= helpers ================= */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const nowS = () => performance.now() / 1000;
const isCoarse = window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
document.getElementById('btnStart')?.addEventListener('click', () => { SFX.init(); SFX.resume(); startGame(); });
let touchMode = isCoarse;
if (touchMode) document.body.classList.add('touch');
function enableTouchMode() {
  if (!touchMode) { touchMode = true; document.body.classList.add('touch'); if (quality === 'high') applyQuality('high'); refreshPromptText(); }
}
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const angleDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const entPos = ent => ent.rig.group.position;
const facingVec = (ent, out) => out.set(Math.sin(ent.facing), 0, Math.cos(ent.facing));
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
function chestPos(ent, out) { return ent.rig.chestObj.getWorldPosition(out || tmpV); }
function freshAnim(extra = {}) {
  return { speed: 0, attack: null, rollT: -1, parryT: -1, drinkT: -1, hurt: 0, flash: 0, lurch: 0, stagger: false, dormant: 0, deathT: null, tele: false, headYaw: 0, exhaust: 0, worry: 0, restSit: 0, victoryT: -1, celebrateT: -1, headPitch: 0, ...extra };
}

/* Spatial audio cue for an entity: distance attenuation + stereo pan from
   its bearing relative to the camera. camYaw is declared further down but
   only read here at runtime, after module init. */
function panForDir(dx, dz) {
  const len = Math.hypot(dx, dz);
  if (len < 0.001) return 0;
  const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
  return clamp(((dx / len) * rightX + (dz / len) * rightZ) * 0.8, -1, 1);
}
function audioCueFor(ent, base = 1) {
  const ep = entPos(ent), pp = entPos(player);
  const dx = ep.x - pp.x, dz = ep.z - pp.z;
  const d = Math.hypot(dx, dz);
  return { dist: d, vol: SFX.volAt(d, base), pan: panForDir(dx, dz) };
}
function panForWorldPos(pos) {
  const pp = entPos(player);
  return panForDir(pos.x - pp.x, pos.z - pp.z);
}

/* ================= renderer / scene ================= */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
$('app').appendChild(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa56a44);
scene.fog = new THREE.FogExp2(0xb0764e, 0.0058);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 700);
camera.position.set(14, 7, 18);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
if ('environmentIntensity' in scene) scene.environmentIntensity = 0.32; // golden hour: env light lifts metals and shadowed stone
const rimLight = new THREE.DirectionalLight(0xffc79a, 0.5);
rimLight.position.set(-18, 9, -30);
scene.add(rimLight);
const bounceLight = new THREE.DirectionalLight(0xffb37a, 0.3);
bounceLight.position.set(14, 4, 22);
scene.add(bounceLight);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
let ssaoPass;
try {
  ssaoPass = new SSAOPassCustom(scene, camera);
} catch (e) {
  console.error('SSAO unavailable, continuing without it:', e);
  ssaoPass = { enabled: false, fxList: [], needsSwap: false, setSize() {}, render() {} };
}
composer.addPass(ssaoPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.55, 0.78);
composer.addPass(bloom);
const gradePass = new ShaderPass(GradeShader);
composer.addPass(gradePass);
composer.addPass(new OutputPass());
const fxaaPass = new FXAAPass();
composer.addPass(fxaaPass);
let useComposer = true;

const world = buildWorld(scene, { ashCount: isCoarse ? 550 : 900, mobile: isCoarse });
ssaoPass.fxList = world.fxObjects;
for (const f of world.flames) world.fxObjects.push(f.group);
world.fxObjects.push(world.ash);
const colliders = world.colliders;
function clampToWorld(pos) {
  // Two-rect world: cathedral arena + Ashen Fields west of the wall.
  // Crossing happens only through the west gate / shortcut openings
  // (west-wall colliders guard the rest of the wall line).
  if (pos.x < -ARENA_LIM) {
    pos.x = clamp(pos.x, -110, -ARENA_LIM);
    pos.z = clamp(pos.z, -40, 27);
  } else {
    pos.x = clamp(pos.x, -ARENA_LIM, ARENA_LIM);
    pos.z = clamp(pos.z, -ARENA_LIM, ARENA_LIM);
  }
}
function resolveCollisions(pos, r) {
  // Two relaxation passes: a single pass can leave an entity wedged between
  // overlapping colliders (pillar + fallen column, boss + pillar), jittering
  // in place instead of sliding out.
  for (let pass = 0; pass < 2; pass++) {
    clampToWorld(pos);
    for (const c of colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z, rr = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        let d = Math.sqrt(d2);
        if (d < 0.0001) { pos.x += rr; continue; }
        const push = rr - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }
  }
}

/* ================= particles: bursts & shockwaves ================= */
const bursts = [];
function spawnBurst(pos, color, count, speed = 3, life = 0.5, grav = 5, size = 0.07, bias = null) {
  const positions = new Float32Array(count * 3);
  const vels = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = pos.x; positions[i * 3 + 1] = pos.y; positions[i * 3 + 2] = pos.z;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(rnd(-1, 1));
    const sp = speed * rnd(0.25, 1);
    vels[i * 3] = Math.sin(ph) * Math.cos(th) * sp + (bias ? bias.x * speed * 0.7 : 0);
    vels[i * 3 + 1] = Math.abs(Math.cos(ph)) * sp * 0.9 + (bias ? bias.y * speed * 0.3 : 0) + speed * 0.22;
    vels[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp + (bias ? bias.z * speed * 0.7 : 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ map: TEX.glow, color, size, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  world.fxObjects.push(pts);
  bursts.push({ pts, vels, life, maxLife: life, grav });
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life -= dt;
    if (b.life <= 0) {
      { const fi = world.fxObjects.indexOf(b.pts); if (fi >= 0) world.fxObjects.splice(fi, 1); }
      scene.remove(b.pts);
      b.pts.geometry.dispose(); b.pts.material.dispose();
      bursts.splice(i, 1);
      continue;
    }
    const p = b.pts.geometry.attributes.position.array;
    for (let j = 0; j < p.length; j += 3) {
      b.vels[j + 1] -= b.grav * dt;
      p[j] += b.vels[j] * dt;
      p[j + 1] += b.vels[j + 1] * dt;
      p[j + 2] += b.vels[j + 2] * dt;
      if (p[j + 1] < 0.03) { p[j + 1] = 0.03; b.vels[j + 1] *= -0.3; }
    }
    b.pts.geometry.attributes.position.needsUpdate = true;
    b.pts.material.opacity = clamp(b.life / b.maxLife, 0, 1);
  }
}

const shockwaves = [];
function spawnShockwave(pos, maxR = 6.5, dmg = 34) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  mat.color.setRGB(1.9, 0.78, 0.22);
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 48), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.08, pos.z);
  mesh.scale.setScalar(0.8);
  scene.add(mesh);
  world.fxObjects.push(mesh);
  const sw = { mesh, r: 0.8, speed: 11.5, maxR, dmg, hit: false, cx: pos.x, cz: pos.z };
  shockwaves.push(sw);
  return sw;
}
function updateShockwaves(dt) {
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i];
    s.r += s.speed * dt;
    s.mesh.scale.setScalar(s.r);
    s.mesh.material.opacity = 0.9 * Math.max(0, 1 - s.r / s.maxR);
    if (!s.hit && gameState === 'playing') {
      const d = Math.hypot(entPos(player).x - s.cx, entPos(player).z - s.cz);
      if (Math.abs(d - s.r) < 0.95) {
        s.hit = true;
        tmpV3.set(s.cx, 0, s.cz);
        damagePlayer(s.dmg, tmpV3, { strike: true, kb: 7.5 });
      }
    }
    if (s.r >= s.maxR) {
      { const fi = world.fxObjects.indexOf(s.mesh); if (fi >= 0) world.fxObjects.splice(fi, 1); }
      scene.remove(s.mesh);
      s.mesh.geometry.dispose(); s.mesh.material.dispose();
      shockwaves.splice(i, 1);
    }
  }
}

/* ================= floating combat text ================= */
const floatPool = [];
{
  const wrap = $('floaters');
  for (let i = 0; i < 16; i++) {
    const el = document.createElement('div');
    el.className = 'floater';
    wrap.appendChild(el);
    floatPool.push({ el, data: null });
  }
}
let floatIdx = 0;
function spawnFloat(worldPos, text, cls = '') {
  const slot = floatPool[floatIdx++ % floatPool.length];
  slot.data = { pos: worldPos.clone(), life: 0.85, max: 0.85 };
  slot.el.textContent = text;
  slot.el.className = 'floater ' + cls;
  slot.el.style.opacity = 1;
}
function updateFloaters(dt) {
  for (const slot of floatPool) {
    const d = slot.data;
    if (!d) continue;
    d.life -= dt;
    if (d.life <= 0) { slot.data = null; slot.el.style.opacity = 0; continue; }
    d.pos.y += dt * 0.85;
    tmpV.copy(d.pos).project(camera);
    if (tmpV.z > 1) { slot.el.style.opacity = 0; continue; }
    const x = (tmpV.x * 0.5 + 0.5) * innerWidth;
    const y = (-tmpV.y * 0.5 + 0.5) * innerHeight;
    const rise = (1 - d.life / d.max) * -38;
    slot.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(${rise.toFixed(1)}px)`;
    slot.el.style.opacity = clamp(d.life / 0.4, 0, 1).toFixed(2);
  }
}

/* ================= entities ================= */
/* Bonfire progression: souls are spent on Vigor (max HP), Endurance (max
   stamina + regen) and Strength (sword damage). Persisted in the save. */
const UPGRADE_MAX = 10, VIGOR_PER = 18, ENDURANCE_PER = 10, STRENGTH_PER = 0.08;
const upgrades = { vigor: 0, endurance: 0, strength: 0 };
const playerMaxHp = () => 220 + upgrades.vigor * VIGOR_PER;
const playerMaxStamina = () => 100 + upgrades.endurance * ENDURANCE_PER;
const staminaRegenRate = () => 36 + upgrades.endurance * 1.5;
const swordDamageMul = () => 1 + upgrades.strength * STRENGTH_PER;
function upgradeCost(track) {
  const lv = upgrades[track];
  if (lv >= UPGRADE_MAX) return null;
  return Math.round((100 * Math.pow(1.5, lv)) / 10) * 10;
}
function applyPlayerStats(refill = false) {
  player.maxHp = playerMaxHp();
  player.maxStamina = playerMaxStamina();
  player.hp = clamp(player.hp, 0, player.maxHp);
  player.stamina = clamp(player.stamina, 0, player.maxStamina);
  if (refill) { player.hp = player.maxHp; player.stamina = player.maxStamina; player.exhausted = false; }
}
function createPlayer() {
  const rig = makeHumanoid({
    helmet: 'knight', armor: 0x9fb0c4, cloth: 0x6e1f28, trim: 0xc9a86a,
    eye: 0xffc36b, shield: true, cape: true, swordLen: 1.08, scale: 1.0, hunch: 0.02,
  });
  rig.group.position.copy(SPAWN_POS);
  rig.group.rotation.y = Math.PI;
  scene.add(rig.group);
  return {
    rig, isPlayer: true, phaseSeed: 3.3, hunch: 0.02,
    maxHp: playerMaxHp(), hp: playerMaxHp(), stamina: playerMaxStamina(), maxStamina: playerMaxStamina(), exhausted: false, staminaDelay: 0,
    flask: 3, maxFlask: 3, souls: 0,
    state: 'idle', stateT: 0, facing: Math.PI, radius: 0.55,
    kb: new THREE.Vector3(), healRemaining: 0, healSparkT: 0,
    rollDir: new THREE.Vector3(0, 0, -1), attackStep: 0, struck: false, drinkHealed: false,
    anim: freshAnim(), walkPhase: 0, moveBlend: 0, _wish: new THREE.Vector3(), _wishMag: 0, _vel: new THREE.Vector3(),
    lastStep: 0,
  };
}
const player = createPlayer();

const ENEMY_DEFS = {
  hollow: { hp: 95, dmg: 18, speed: 3.5, range: 2.8, souls: 120, poise: 60, aggroR: 13, radius: 0.55, dur: 0.98, scale: 1 },
  brute: { hp: 170, dmg: 25, speed: 3.1, range: 3.0, souls: 260, poise: 110, aggroR: 14, radius: 0.62, dur: 1.14, scale: 1.14 },
  boss: { hp: 1050, dmg: 27, speed: 4.6, range: 3.7, souls: 4000, poise: 230, aggroR: 16, radius: 0.85, dur: 1.0, scale: 1.22 },
};
const TELE_GEO = (() => {
  const flat = g => { g.rotateX(-Math.PI / 2); return g; };
  return {
    sector: flat(new THREE.RingGeometry(0.5, 1, 40, 1, -Math.PI / 2 - 1.0, 2.0)),
    sweep: flat(new THREE.RingGeometry(0.4, 1, 48, 1, -Math.PI / 2 - 1.45, 2.9)),
    circle: flat(new THREE.CircleGeometry(1, 36)),
  };
})();

function createEnemy(kind, x, z, facingY) {
  const def = ENEMY_DEFS[kind];
  const isBoss = kind === 'boss';
  const rig = makeHumanoid(isBoss ? {
    helmet: 'boss', armor: 0x484e59, cloth: 0x5e1620, trim: 0xd8af5e, eye: 0xff5a26,
    cape: true, swordLen: 1.72, swordWidth: 0.13, scale: def.scale, hunch: 0.06,
  } : kind === 'brute' ? {
    helmet: 'hollow', armor: 0x77675a, cloth: 0x5d2b22, skin: 0xa89880, eye: 0xffb03a,
    swordLen: 1.18, swordWidth: 0.09, scale: def.scale, hunch: 0.4,
  } : {
    helmet: 'hollow', armor: 0x6b6257, cloth: 0x4c4238, skin: 0xa89a84, eye: 0xcfe6ff,
    swordLen: 0.95, swordWidth: 0.075, scale: 1, hunch: 0.38,
  });
  rig.group.position.set(x, 0, z);
  rig.group.rotation.y = facingY;
  scene.add(rig.group);
  const ent = {
    rig, kind, isBoss, hunch: rig.group.scale.y > 1.1 && isBoss ? 0.06 : (kind === 'hollow' || kind === 'brute' ? 0.38 : 0.05),
    phaseSeed: rnd(0, 10),
    spawn: new THREE.Vector3(x, 0, z), spawnFacing: facingY, facing: facingY,
    baseHp: def.hp, maxHp: def.hp, hp: def.hp,
    dmg: def.dmg, speedChase: def.speed, range: def.range, soulsGain: def.souls,
    basePoise: def.poise, poise: def.poise, aggroR: def.aggroR, radius: def.radius, atkDur: def.dur,
    alive: true, state: isBoss ? 'dormant' : 'idle', stateT: 0, cooldown: rnd(0.4, 1),
    leapCd: 3, aggro: false, struck: false, pendingDmg: def.dmg, comboLeft: 0,
    staggerT: 0, deathT: null, roarDone: false, phase2: false, emberT: 0,
    leapFrom: new THREE.Vector3(), leapTo: new THREE.Vector3(),
    anim: freshAnim(isBoss ? { dormant: 1 } : {}), walkPhase: rnd(0, 6), moveBlend: 0,
  };
  // fiery ground telegraph: readable windups make hard attacks fair
  const teleMat = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  teleMat.color.setRGB(2.0, 0.55, 0.14);
  const tele = new THREE.Mesh(TELE_GEO.sector, teleMat);
  tele.position.y = 0.055;
  tele.renderOrder = 3;
  tele.visible = false;
  scene.add(tele);
  world.fxObjects.push(tele);
  ent.teleMesh = tele;
  if (isBoss) {
    const bl = new THREE.PointLight(0xff6a26, 0, 14, 2);
    bl.position.set(0, 2.2, 0);
    rig.group.add(bl);
    ent.bossLight = bl;
  }
  return ent;
}
const enemies = [
  createEnemy('hollow', -8, 6, 0.5),
  createEnemy('hollow', 8.5, 10, -0.4),
  createEnemy('brute', -6, -12, 0.25),
  createEnemy('hollow', 7.5, -15, 0.1),
  // Ashen Fields (Zone 2, west) — respawn there on rest like everywhere else
  createEnemy('hollow', -48, 4, 1.4),
  createEnemy('hollow', -64, -14, 1.1),
  createEnemy('brute', -82, -4, 1.9),
  createEnemy('hollow', -74, 13, 2.7),
];
const boss = createEnemy('boss', 0, -19, 0);
enemies.push(boss);

/* lock-on marker */
const lockMarker = new THREE.Group();
{
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.17),
    new THREE.MeshBasicMaterial({ toneMapped: false }));
  m.material.color.setRGB(1.7, 1.15, 0.3);
  lockMarker.add(m);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xffb84d, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(1.3);
  lockMarker.add(s);
  lockMarker.visible = false;
  scene.add(lockMarker);
}
let lockedTarget = null;

/* contact blob shadows + sword trails */
const _blobTex = makeBlobTexture();
const _blobGeo = new THREE.PlaneGeometry(1, 1);
_blobGeo.rotateX(-Math.PI / 2);
function makeBlobShadow(ent, opacity) {
  const m = new THREE.Mesh(_blobGeo, new THREE.MeshBasicMaterial({ map: _blobTex, transparent: true, opacity, depthWrite: false }));
  m.position.y = 0.032;
  m.renderOrder = 1;
  scene.add(m);
  ent.blob = { mesh: m, baseOpacity: opacity, baseScale: ent.radius * 3.6 };
}
makeBlobShadow(player, 0.5);
for (const e of enemies) makeBlobShadow(e, e.isBoss ? 0.58 : 0.5);
world.fxObjects.push(lockMarker);
let playerTrail, bossTrail;
try {
  playerTrail = new SwordTrail(scene, 0xbfd4ff, 1.0, world.fxObjects);
  bossTrail = new SwordTrail(scene, 0xff8c3b, 1.12, world.fxObjects);
} catch (e) {
  console.error('Sword trails unavailable:', e);
  playerTrail = bossTrail = { update() {} };
}
function updateBlobShadows() {
  for (const ent of [player, ...enemies]) {
    if (!ent.blob) continue;
    const p = entPos(ent);
    ent.blob.mesh.position.set(p.x, 0.032, p.z);
    const h = clamp(p.y, 0, 3);
    const sc = ent.blob.baseScale * (1 + h * 0.4);
    ent.blob.mesh.scale.set(sc, 1, sc);
    ent.blob.mesh.material.opacity = ent.blob.baseOpacity * (1 - h * 0.55) * (ent.rig.group.visible ? 1 : 0);
  }
}
function updateTrails(dt) {
  const pa = player.anim.attack;
  playerTrail.update(player.rig.swordG, player.rig.swordTip, !!pa && (pa.t / pa.dur) > (WINDUP_END[pa.type] ?? 0.4) * 0.62, dt);
  const ba = boss.anim.attack;
  bossTrail.update(boss.rig.swordG, boss.rig.swordTip, boss.alive && !!ba && (ba.t / ba.dur) > (WINDUP_END[ba.type] ?? 0.45) * 0.62, dt);
}

/* bloodstain */
const stainGroup = new THREE.Group();
{
  const c1 = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false }));
  c1.material.color.setRGB(0.15, 1.25, 0.45);
  c1.rotation.x = -Math.PI / 2;
  const c2 = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false }));
  c2.material.color.setRGB(0.4, 2.0, 0.8);
  c2.rotation.x = -Math.PI / 2; c2.position.y = 0.012;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0x39ff8e, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(3.4); s.position.y = 0.7;
  stainGroup.add(c1, c2, s);
  stainGroup.position.y = 0.04;
  stainGroup.visible = false;
  scene.add(stainGroup);
world.fxObjects.push(stainGroup);
}
let stain = null;

/* ================= game state ================= */
let gameState = 'menu'; // menu | playing | paused | dead | victory
let startedOnce = false;
let resting = false;
let bonfireOpen = false; // bonfire menu open (resting locks movement meanwhile)
let shortcutOpen = false; // west-wall shortcut gate (opened from the Fields side)
const SHORTCUT_POS = new THREE.Vector3(-39.6, 0, 24); // fields-side interact point
function applyShortcutState(instant) {
  for (const b of world.shortcutBlockers) {
    const i = colliders.indexOf(b);
    if (i >= 0) colliders.splice(i, 1);
  }
  world.openGate(instant);
}
let firstRest = true;
let seenBeats = new Set(); // one-time shared-experience moments (persisted in save)
function beatOnce(name) { if (seenBeats.has(name)) return false; seenBeats.add(name); return true; }
let cycle = 1;
let bossDefeated = false;
let rawTime = 0;
let shake = 0, hitstopT = 0, slowmoT = 0, slowmoScale = 1;
let camPunch = 0; // short camera push-in on impacts (parries, heavy hits taken)
let hitDirT = 0, hitDirDeg = 0; // directional damage indicator
let fovKick = 0;
let hurtFlashT = 0;
let perfectDodgeCd = 0;
let crackleT = 0;
let ambT = 2.2; // next ambient world event (drip / rat / chain / stone)
let suppressLockPause = false;
let lastDenyT = 0;

function slowmo(scale, dur) { slowmoScale = scale; slowmoT = Math.max(slowmoT, dur); }
function bossHpScale() { return 1 + (cycle - 1) * 0.6; }

/* save / load */
const SAVE_KEY = 'ashenfall-save-v1';
function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!d) return;
    player.souls = d.souls | 0;
    cycle = Math.max(1, d.cycle | 0 || 1);
    bossDefeated = !!d.bossDefeated;
    firstRest = !d.lit;
    if (d.upg) for (const t of ['vigor', 'endurance', 'strength']) upgrades[t] = clamp(d.upg[t] | 0, 0, UPGRADE_MAX);
    applyPlayerStats(true);
    shortcutOpen = !!d.shortcut;
    if (Array.isArray(d.beats)) seenBeats = new Set(d.beats.filter(b => typeof b === 'string'));
    if (shortcutOpen) applyShortcutState(true);
  } catch (e) { /* fresh journey */ }
}
function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ souls: player.souls, cycle, bossDefeated, lit: !firstRest, upg: { ...upgrades }, shortcut: shortcutOpen, beats: [...seenBeats] }));
  } catch (e) { /* storage unavailable */ }
}

/* ================= UI refs & helpers ================= */
const ui = {
  hpFill: $('hpFill'), hpGhost: $('hpGhost'), stFill: $('stFill'), stWrap: $('stBarWrap'),
  flaskPips: $('flaskPips'), flaskText: $('flaskText'), souls: $('soulsCount'), soulsBox: $('soulsBox'),
  bossWrap: $('bossBarWrap'), bossFill: $('bossFill'), prompt: $('prompt'), toast: $('toast'),
  banner: $('banner'), bannerMain: $('bannerMain'), bannerSub: $('bannerSub'),
  death: $('deathScreen'), deathSub: $('deathSub'), fade: $('fadeBlack'),
  hurtFlash: $('hurtFlash'), hitDir: $('hitDir'), hint: $('hint'), objective: $('objective'), interactBtn: $('btnInteract'),
};
let bannerTimer = null, toastTimer = null;
function showBanner(main, sub = '', dur = 3000) {
  ui.bannerMain.textContent = main;
  ui.bannerSub.textContent = sub;
  ui.banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => ui.banner.classList.remove('show'), dur);
}
function toast(text, dur = 1400) {
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), dur);
}
let lastSoulsShown = -1;
function updateSoulsHUD(pop = false) {
  if (player.souls !== lastSoulsShown) {
    lastSoulsShown = player.souls;
    ui.souls.textContent = player.souls.toLocaleString('en-US');
    if (pop) {
      ui.soulsBox.classList.remove('pop');
      void ui.soulsBox.offsetWidth;
      ui.soulsBox.classList.add('pop');
    }
  }
}
function refreshFlaskHUD() {
  let html = '';
  for (let i = 0; i < player.maxFlask; i++) html += `<span class="flaskPip${i < player.flask ? '' : ' empty'}"></span>`;
  ui.flaskPips.innerHTML = html;
  ui.flaskText.textContent = player.flask;
}
function refreshObjective() {
  let t = bossDefeated ? '⚔&nbsp; Ashenfall is quiet — for now' : '⚔&nbsp; Slay Malgorath, the Ash-Bound Knight';
  if (cycle > 1) t += `&nbsp;· Journey ${cycle}`;
  ui.objective.innerHTML = t;
}
function refreshPromptText(gate = false) {
  ui.prompt.textContent = gate
    ? (touchMode ? '⚗ TAP “OPEN GATE”' : 'E — OPEN SHORTCUT GATE')
    : (touchMode ? '⚗ TAP “BONFIRE”' : 'E — BONFIRE · REST & UPGRADE');
}
function updateHUD() {
  const hf = clamp(player.hp / player.maxHp, 0, 1);
  ui.hpFill.style.transform = `scaleX(${hf})`;
  ui.hpGhost.style.transform = `scaleX(${hf})`;
  ui.stFill.style.transform = `scaleX(${clamp(player.stamina / player.maxStamina, 0, 1)})`;
  ui.stWrap.classList.toggle('exhausted', player.exhausted);
  document.body.classList.toggle('lowhp', gameState === 'playing' && player.hp < player.maxHp * 0.3 && player.hp > 0);
  const bossEngaged = boss.alive && !['dormant', 'dead', 'gone'].includes(boss.state);
  ui.bossWrap.classList.toggle('show', bossEngaged);
  if (bossEngaged) {
    ui.bossFill.style.transform = `scaleX(${clamp(boss.hp / boss.maxHp, 0, 1)})`;
    ui.bossWrap.classList.toggle('phase2', boss.phase2);
  }
  updateSoulsHUD();
}
function hideBossBar() { ui.bossWrap.classList.remove('show', 'phase2'); }

/* ================= combat core ================= */
const isIframe = () => player.state === 'roll' && player.stateT > 0.03 && player.stateT < 0.37;
function spendStamina(cost) {
  if (player.stamina < cost * 0.35) return false;
  player.stamina = Math.max(0, player.stamina - cost);
  player.staminaDelay = 0.55;
  if (player.stamina <= 0) player.exhausted = true;
  return true;
}
function denyFeedback() {
  const t = nowS();
  if (t - lastDenyT > 0.5) {
    lastDenyT = t;
    toast('EXHAUSTED', 800);
    SFX.deny();
  }
}
function triggerPerfectDodge() {
  if (perfectDodgeCd > 0) return;
  perfectDodgeCd = 1.0;
  slowmo(0.25, 0.6);
  fovKick = Math.max(fovKick, 5);
  camPunch = Math.max(camPunch, 0.7);
  toast('PERFECT DODGE', 1100);
  SFX.perfectDodge();
  if (beatOnce('perfect-first')) player.anim.celebrateT = 0; // first perfect dodge: he raises his sword
  tmpV.copy(entPos(player)); tmpV.y = 0.3;
  spawnBurst(tmpV, 0xcfe0ff, 16, 3.0, 0.5, 1, 0.06);
  spawnBurst(tmpV, 0xffffff, 7, 1.6, 0.35, -1, 0.045);
}
function damagePlayer(amount, fromPos, opts = {}) {
  if (gameState !== 'playing' || player.state === 'dead') return;
  if (isIframe()) {
    if (opts.strike) triggerPerfectDodge();
    return;
  }
  player.hp = Math.max(0, player.hp - amount);
  player.anim.flash = 1;
  player.anim.hurt = 1;
  hurtFlashT = 1;
  const heavyHit = amount >= 30 || (opts.kb || 0) >= 6.5;
  shake += heavyHit ? 0.62 : 0.42;
  hitstopT = Math.max(hitstopT, heavyHit ? 0.04 : 0.018);
  fovKick = heavyHit ? -3 : -1.6;
  camPunch = Math.max(camPunch, heavyHit ? 0.75 : 0.4);
  tmpV.set(entPos(player).x - fromPos.x, 0, entPos(player).z - fromPos.z);
  if (tmpV.lengthSq() > 0.0001) {
    tmpV.normalize(); // unit knock direction (source -> player)
    // body lurch: positive when the blow comes from the front
    const facingDot = tmpV.x * Math.sin(player.facing) + tmpV.z * Math.cos(player.facing);
    player.anim.lurch = clamp(-facingDot, -1, 1) * (heavyHit ? 0.5 : 0.32);
    // directional indicator: bearing of the source relative to the camera
    const toSrcX = -tmpV.x, toSrcZ = -tmpV.z;
    const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
    hitDirDeg = Math.atan2(toSrcX * rightX + toSrcZ * rightZ, toSrcX * fwdX + toSrcZ * fwdZ) * 180 / Math.PI;
    hitDirT = 1;
    // blood/ember burst thrown away from the blow
    chestPos(player, tmpV2);
    spawnBurst(tmpV2, heavyHit ? 0xff5a3c : 0xe8452e, heavyHit ? 20 : 12, heavyHit ? 4.6 : 3.4, 0.5, 5, 0.07, tmpV);
    tmpV.multiplyScalar(opts.kb || 5);
    player.kb.add(tmpV);
  }
  SFX.hurt(amount, { pan: panForWorldPos(fromPos), dist: distXZ(entPos(player), fromPos) });
  player.state = 'hurt';
  player.stateT = 0;
  player.anim.attack = null;
  player.anim.drinkT = -1;
  player.anim.parryT = -1;
  player.healRemaining = 0;
  if (player.hp <= 0) die();
}
function triggerStagger(ent, dur) {
  ent.staggerT = dur;
  ent.state = 'stagger';
  ent.anim.attack = null;
  ent.anim.tele = false;
  ent.anim.stagger = true;
  ent.anim.lurch = 0.5;
  SFX.stagger({ pan: audioCueFor(ent).pan });
}
function setAggro(ent) {
  if (ent.aggro) return;
  ent.aggro = true;
  if (!ent.isBoss && ent.state === 'idle') {
    ent.state = 'chase';
    SFX.alert(distXZ(entPos(ent), entPos(player)));
  }
}
function damageEnemy(ent, amt, heavy, hitPos, fromDir, opts = {}) {
  if (!ent.alive || ent.state === 'dormant' || ent.state === 'waking' || ent.state === 'dead' || ent.state === 'gone') return;
  const staggered = ent.staggerT > 0;
  amt *= swordDamageMul(); // Strength upgrades sharpen every player blow (incl. riposte)
  const finalAmt = amt * (staggered ? 1.5 : 1);
  ent.hp -= finalAmt;
  spawnFloat(hitPos, String(Math.round(finalAmt)), (heavy || staggered) ? 'crit' : 'gold');
  spawnBurst(hitPos, heavy ? 0xffa03c : 0xffd9a0, heavy ? 20 : 11, heavy ? 5.6 : 3.8, 0.5, 6, 0.07, fromDir || null);
  spawnBurst(hitPos, 0xfff1cf, heavy ? 8 : 4, heavy ? 3.2 : 2.2, 0.3, 3, 0.045, fromDir || null);
  if (!opts.quiet) {
    const cue = audioCueFor(ent, 1);
    SFX.hit(heavy, { pan: cue.pan, dist: cue.dist, power: (heavy ? 1.05 : 0.62) * (staggered ? 1.25 : 1) });
  }
  ent.anim.flash = 1;
  ent.anim.hurt = 1;
  if (fromDir) {
    const facingDot = fromDir.x * Math.sin(ent.facing) + fromDir.z * Math.cos(ent.facing);
    ent.anim.lurch = clamp(-facingDot, -1, 1) * (heavy ? 0.42 : 0.2) * (staggered ? 1.35 : 1);
  }
  setAggro(ent);

  if (ent.isBoss && !ent.phase2 && ent.hp <= ent.maxHp * 0.5 && ent.hp > 0) {
    ent.phase2 = true;
    SFX.roar(true);
    toast('MALGORATH BURNS WITH ASHEN FIRE', 2200);
    chestPos(ent, tmpV);
    spawnBurst(tmpV, 0xff7a26, 42, 5, 1.0, -2, 0.09);
    shake += 0.5;
  }

  if (ent.hp <= 0) { killEnemy(ent, fromDir); return; }

  if (!staggered) {
    ent.poise -= amt * (heavy ? 1.7 : 1);
    if (ent.poise <= 0) {
      triggerStagger(ent, ent.isBoss ? 1.9 : 1.5);
    } else if (ent.state === 'attack' && ((Math.random() < 0.3 && !ent.isBoss) || (ent.isBoss && heavy && Math.random() < 0.15))) {
      ent.anim.attack = null;
      ent.anim.tele = false;
      ent.state = 'recover';
      ent.stateT = 0;
      ent.cooldown = Math.max(ent.cooldown, 0.5);
    }
  }
  // knockback nudge
  if (fromDir) {
    const push = (heavy ? 0.4 : 0.14) * (ent.isBoss ? 0.3 : 1);
    entPos(ent).addScaledVector(fromDir, push);
  }
}
function killEnemy(ent, fromDir) {
  ent.alive = false;
  ent.hp = 0;
  ent.state = 'dead';
  ent.deathT = 0;
  ent.anim.attack = null;
  ent.anim.tele = false;
  ent.anim.stagger = false;
  ent.anim.speed = 0;
  ent.staggerT = 0;
  if (lockedTarget === ent) lockedTarget = null;
  chestPos(ent, tmpV);
  spawnBurst(tmpV, 0xff8c3b, ent.isBoss ? 64 : 26, ent.isBoss ? 6 : 3.6, 1.1, -1.5, 0.09);
  tmpV.y += 0.4;
  spawnBurst(tmpV, 0x9aa3b5, ent.isBoss ? 40 : 16, 2.4, 0.9, 2.5, 0.08);
  SFX.roar(false);
  addSouls(ent.soulsGain, entPos(ent));
  if (!ent.isBoss && player.state !== 'dead') player.anim.victoryT = 0; // relief: sword lowers
  if (ent.isBoss) onBossKilled();
}
function addSouls(n, pos) {
  player.souls += n;
  updateSoulsHUD(true);
  if (pos) {
    tmpV.set(pos.x, pos.y + 2.1, pos.z);
    spawnFloat(tmpV, `+${n.toLocaleString('en-US')} SOULS`, 'souls');
  }
  saveGame();
}
function parrySuccess(ent) {
  const cue = audioCueFor(ent);
  SFX.parry({ pan: cue.pan, dist: cue.dist });
  hitstopT = 0.1;
  shake += 0.5;
  fovKick = Math.max(fovKick, 4);
  camPunch = Math.max(camPunch, 1);
  chestPos(player, tmpV);
  tmpV.y += 0.5;
  spawnBurst(tmpV, 0xffe9a8, 28, 5.2, 0.6, 3, 0.09);
  spawnBurst(tmpV, 0xffffff, 10, 2.6, 0.35, 1, 0.05);
  spawnFloat(tmpV, 'PARRY!', 'crit');
  triggerStagger(ent, ent.isBoss ? 2.4 : 2.0);
  chestPos(ent, tmpV2);
  facingVec(player, tmpV3);
  damageEnemy(ent, 42, true, tmpV2, tmpV3, { quiet: true });
}
function onBossKilled() {
  bossDefeated = true;
  hideBossBar();
  shake += 0.7;
  slowmo(0.3, 0.9);
  showBanner('GREAT ENEMY FELLED', 'MALGORATH IS ASH UPON THE WIND', 3400);
  setTimeout(() => SFX.victory(), 450);
  refreshObjective();
  saveGame();
  setTimeout(() => { if (gameState === 'playing') showVictory(); }, 3300);
}

/* ================= enemy AI ================= */
function turnTo(ent, targetAngle, rate, dt) {
  ent.facing = angleLerp(ent.facing, targetAngle, 1 - Math.exp(-rate * dt));
}
function startEnemyAttack(ent, forced) {
  const d = distXZ(entPos(ent), entPos(player));
  let type = 'enemy', dur = ent.atkDur, dmg = ent.dmg;
  if (ent.isBoss) {
    if (forced === 'chain') { type = 'sweep'; dur = 0.78; dmg = ent.dmg * 0.85; }
    else if (d < 4.8 && Math.random() < 0.36) { type = 'slam'; dur = 1.25; dmg = 38; }
    else if (d < 4.6 && Math.random() < 0.42) { type = 'sweep'; dur = 0.85; dmg = ent.dmg * 0.92; ent.comboLeft = ent.phase2 ? 2 : 1; }
    else { type = 'enemy'; dur = 1.0; dmg = ent.dmg; ent.comboLeft = ent.phase2 ? 1 : 0; }
  }
  ent.state = 'attack';
  ent.stateT = 0;
  ent.struck = false;
  ent.pendingDmg = dmg;
  ent.anim.attack = { t: 0, dur, type, flip: Math.random() < 0.5 ? -1 : 1 };
  ent.anim.tele = true;
  if (d < 24) { const cue = audioCueFor(ent); SFX.windup(cue.dist, type, cue.pan, ent.isBoss); }
}
function doStrike(ent) {
  const ep = entPos(ent), pp = entPos(player);
  const d = distXZ(ep, pp);
  // parry check first
  facingVec(ent, tmpV);
  const toPlayerCos = d > 0.001 ? ((pp.x - ep.x) / d) * tmpV.x + ((pp.z - ep.z) / d) * tmpV.z : 1;
  if (ent.anim.attack && ent.anim.attack.type === 'slam' && ent.isBoss) {
    SFX.slam(audioCueFor(ent));
    shake += 0.55;
    camPunch = Math.max(camPunch, 0.7);
    facingVec(ent, tmpV2);
    tmpV3.copy(ep).addScaledVector(tmpV2, 1.1);
    tmpV3.y = 0.2;
    spawnBurst(tmpV3, 0xb0a58e, 26, 4.5, 0.7, 4, 0.09);
    spawnShockwave(tmpV3, 6.8, 36);
    return;
  }
  if (player.state === 'parry' && player.stateT < 0.27 && d < 3.9 && toPlayerCos > 0.05) {
    parrySuccess(ent);
    return;
  }
  if (d <= ent.range && toPlayerCos > 0.15) {
    damagePlayer(ent.pendingDmg, ep, { strike: true, kb: ent.isBoss ? 6.5 : 4.5 });
    return;
  }
  // whiff — sparks off the sword tip
  if (d < 7 && ent.rig.swordTip) {
    ent.rig.swordTip.getWorldPosition(tmpV);
    spawnBurst(tmpV, 0xcfd8e6, 5, 1.5, 0.3, 1, 0.05);
  }
}
function startWake(ent) {
  ent.state = 'waking';
  ent.stateT = 0;
  ent.roarDone = false;
  ent.aggro = true;
  showBanner('MALGORATH', 'THE ASH-BOUND KNIGHT', 3200);
}

const WINDUP_END = { light: 0.35, heavy: 0.55, enemy: 0.5, sweep: 0.45, slam: 0.62 };

function updateTelegraphs() {
  for (const ent of enemies) {
    const m = ent.teleMesh;
    if (!m) continue;
    const atk = ent.anim.attack;
    const isLeap = ent.isBoss && ent.state === 'leap';
    const active = ent.alive && ((ent.state === 'attack' && atk) || isLeap);
    m.visible = !!active;
    if (!active) continue;
    const ep = entPos(ent);
    if (isLeap) {
      m.geometry = TELE_GEO.circle;
      m.position.set(ent.leapTo.x, 0.055, ent.leapTo.z);
      m.rotation.set(0, 0, 0);
      const r = 3.4;
      m.scale.set(r, 1, r);
      m.material.opacity = 0.22 + Math.sin(rawTime * 18) * 0.08;
      continue;
    }
    const wEnd = (WINDUP_END[atk.type] ?? 0.4) * atk.dur;
    const sAt = (STRIKE_AT[atk.type] ?? 0.55) * atk.dur;
    const wind = clamp(atk.t / Math.max(0.001, wEnd), 0, 1);
    const afterStrike = atk.t > sAt ? Math.max(0, 1 - (atk.t - sAt) / 0.14) : 0;
    const front = atk.type === 'slam' ? 1.15 : 0.3;
    m.position.set(ep.x + Math.sin(ent.facing) * front, 0.055, ep.z + Math.cos(ent.facing) * front);
    m.rotation.set(0, ent.facing, 0);
    m.geometry = atk.type === 'slam' ? TELE_GEO.circle : (atk.type === 'sweep' ? TELE_GEO.sweep : TELE_GEO.sector);
    const baseR = atk.type === 'slam' ? 3.3 : ent.range + 0.55;
    const r = baseR * (atk.type === 'slam' ? (0.82 + 0.18 * wind) : 1);
    m.scale.set(r, 1, r);
    const strength = ent.isBoss ? 1 : 0.65;
    m.material.opacity = clamp((0.1 + 0.34 * wind + afterStrike * 0.3) * strength, 0, 0.85);
    m.material.color.setRGB(1.6 + afterStrike * 0.9, 0.5 - wind * 0.18 + afterStrike * 0.2, 0.13);
  }
}
function updateEnemy(ent, dt) {
  const A = ent.anim;
  const ep = entPos(ent), pp = entPos(player);
  A.flash = Math.max(0, A.flash - dt * 3.2);
  A.hurt = Math.max(0, A.hurt - dt * 4);

  if (ent.state === 'gone') return;

  if (ent.state === 'dead') {
    ent.deathT += dt;
    A.deathT = ent.deathT;
    A.speed = 0;
    if (ent.deathT > 1.15) ent.rig.setFade(clamp(1 - (ent.deathT - 1.15) / 0.65, 0, 1));
    if (ent.deathT > 1.85) { ent.state = 'gone'; ent.rig.group.visible = false; }
    animateHumanoid(ent, dt, rawTime);
    return;
  }

  if (ent.state === 'dormant') {
    A.speed = 0;
    A.headYaw = Math.sin(rawTime * 0.3 + ent.phaseSeed) * 0.1;
    animateHumanoid(ent, dt, rawTime);
    if (distXZ(ep, pp) < 15.5 && player.state !== 'dead') startWake(ent);
    return;
  }
  if (ent.state === 'waking') {
    ent.stateT += dt;
    A.dormant = 1 - clamp(ss01(ent.stateT / 1.5, 0.1, 0.8), 0, 1);
    A.headYaw = 0;
    A.speed = 0;
    if (ent.stateT > 0.55 && !ent.roarDone) {
      ent.roarDone = true;
      SFX.roar(true);
      shake += 0.55;
      tmpV.copy(ep); tmpV.y = 0.3;
      spawnBurst(tmpV, 0x8b93a5, 30, 4, 0.8, 3, 0.09);
    }
    if (ent.stateT >= 1.5) {
      ent.state = 'chase';
      ent.cooldown = 0.9;
      A.dormant = 0;
    }
    animateHumanoid(ent, dt, rawTime);
    return;
  }
  if (ent.staggerT > 0) {
    ent.staggerT -= dt;
    A.speed = 0;
    if (ent.staggerT <= 0) {
      A.stagger = false;
      ent.poise = ent.basePoise * (ent.isBoss ? 1 + (cycle - 1) * 0.25 : 1);
      ent.state = ent.aggro ? 'chase' : 'idle';
    }
    animateHumanoid(ent, dt, rawTime);
    return;
  }

  const d = distXZ(ep, pp);
  const toPlayerAngle = Math.atan2(pp.x - ep.x, pp.z - ep.z);
  ent.stateT += dt;

  switch (ent.state) {
    case 'idle': {
      A.tele = false;
      A.headYaw = Math.sin(rawTime * 0.45 + ent.phaseSeed) * 0.55;
      const ds = distXZ(ep, ent.spawn);
      if (ds > 1.8) {
        const ang = Math.atan2(ent.spawn.x - ep.x, ent.spawn.z - ep.z);
        ep.x += Math.sin(ang) * 1.7 * dt;
        ep.z += Math.cos(ang) * 1.7 * dt;
        turnTo(ent, ang, 3, dt);
        A.speed = 1.7;
      } else {
        turnTo(ent, ent.spawnFacing, 2, dt);
        A.speed = 0;
      }
      if (d < ent.aggroR || lockedTarget === ent) setAggro(ent);
      break;
    }
    case 'chase': {
      ent.cooldown -= dt;
      ent.leapCd -= dt;
      A.headYaw = 0;
      if (ent.isBoss && ent.leapCd <= 0 && d > 10 && d < 23 && ent.cooldown <= 0) {
        ent.state = 'leap';
        ent.stateT = 0;
        ent.leapFrom.copy(ep);
        ent.leapTo.set(clamp(pp.x, -34, 34), 0, clamp(pp.z, -34, 34));
        ent.anim.attack = { t: 0, dur: 0.85, type: 'slam', flip: 1 };
        ent.anim.tele = true;
        SFX.roar(false);
        break;
      }
      if (d > ent.range) {
        const sp = ent.speedChase * ((ent.isBoss && ent.phase2) ? 1.18 : 1);
        ep.x += Math.sin(toPlayerAngle) * sp * dt;
        ep.z += Math.cos(toPlayerAngle) * sp * dt;
        turnTo(ent, toPlayerAngle, ent.isBoss ? 1.9 : 2.8, dt);
        A.speed = sp;
        if (!ent.aggro) setAggro(ent);
      } else {
        turnTo(ent, toPlayerAngle, 4.5, dt);
        A.speed = 0;
        if (ent.cooldown <= 0 && player.state !== 'dead') startEnemyAttack(ent);
      }
      break;
    }
    case 'attack': {
      const atk = A.attack;
      if (!atk) { ent.state = 'recover'; ent.stateT = 0; break; }
      atk.t += dt;
      const wEnd = (WINDUP_END[atk.type] ?? 0.4) * atk.dur;
      const sAt = (STRIKE_AT[atk.type] ?? 0.55) * atk.dur;
      if (atk.t < wEnd) {
        turnTo(ent, toPlayerAngle, ent.isBoss ? 0.85 : 1.15, dt); // track — sidestep!
        A.speed = 0;
      } else {
        A.speed = 0;
        if (atk.t < sAt) { // menace step-in: ease in/out instead of constant-speed sliding
          facingVec(ent, tmpV);
          const stepPhase = clamp((atk.t - wEnd) / Math.max(0.001, sAt - wEnd), 0, 1);
          const surge = 0.35 + Math.sin(stepPhase * Math.PI) * 0.95;
          ep.addScaledVector(tmpV, dt * (ent.isBoss ? 1.35 : 2.05) * surge);
          A.speed = 1.4 + surge * 0.8;
        }
      }
      if (!ent.struck && atk.t >= sAt) {
        ent.struck = true;
        A.tele = false;
        { const cue = audioCueFor(ent, 1.15); SFX.swing(cue.vol, atk.type === 'slam' || atk.type === 'heavy', atk.type, { pan: cue.pan }); }
        doStrike(ent);
      }
      if (atk.t >= atk.dur) {
        A.attack = null;
        if (ent.isBoss && ent.comboLeft > 0 && d < 5.6 && player.state !== 'dead' && ent.state !== 'stagger') {
          ent.comboLeft--;
          startEnemyAttack(ent, 'chain');
        } else {
          ent.state = 'recover';
          ent.stateT = 0;
          ent.cooldown = ent.isBoss ? (ent.phase2 ? rnd(0.35, 0.7) : rnd(0.7, 1.2)) : rnd(0.5, 1.15);
        }
      }
      break;
    }
    case 'leap': {
      const p = clamp(ent.stateT / 0.85, 0, 1);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      ep.x = lerp(ent.leapFrom.x, ent.leapTo.x, ease);
      ep.z = lerp(ent.leapFrom.z, ent.leapTo.z, ease);
      ep.y = Math.sin(p * Math.PI) * 2.7;
      if (A.attack) A.attack.t += dt;
      A.speed = 5;
      if (p >= 1) {
        ep.y = 0;
        A.attack = null;
        A.tele = false;
        resolveCollisions(ep, ent.radius);
        SFX.slam(audioCueFor(ent));
        shake += 0.55;
        camPunch = Math.max(camPunch, 0.65);
        tmpV.copy(ep); tmpV.y = 0.25;
        spawnBurst(tmpV, 0xb0a58e, 26, 4.5, 0.7, 4, 0.09);
        spawnShockwave(ep, 6.5, 32);
        ent.state = 'recover';
        ent.stateT = 0;
        ent.cooldown = 1.1;
        ent.leapCd = ent.phase2 ? 4 : 6.5;
      }
      break;
    }
    case 'recover': {
      A.speed = 0;
      turnTo(ent, toPlayerAngle, 2, dt);
      if (ent.stateT > 0.45) ent.state = 'chase';
      break;
    }
    default:
      ent.state = 'idle';
  }

  ent.rig.group.rotation.y = ent.facing;

  // boss phase-2 ember aura
  if (ent.isBoss && ent.bossLight) {
    const target = ent.phase2 ? 24 + Math.sin(rawTime * 9) * 5 : 0;
    ent.bossLight.intensity += (target - ent.bossLight.intensity) * Math.min(1, dt * 4);
    if (ent.phase2) {
      ent.emberT -= dt;
      if (ent.emberT <= 0) {
        ent.emberT = 0.14;
        chestPos(ent, tmpV);
        tmpV.y -= 0.5;
        spawnBurst(tmpV, 0xff7a26, 3, 0.9, 0.8, -2.2, 0.06);
      }
    }
  }

  animateHumanoid(ent, dt, rawTime);
}
function ss01(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

function resetEnemy(ent) {
  ent.rig.group.position.copy(ent.spawn);
  ent.rig.group.rotation.set(0, ent.spawnFacing, 0);
  ent.facing = ent.spawnFacing;
  ent.maxHp = Math.round(ent.baseHp * (ent.isBoss ? bossHpScale() : 1));
  ent.hp = ent.maxHp;
  ent.poise = ent.maxPoise = ent.basePoise * (ent.isBoss ? 1 + (cycle - 1) * 0.25 : 1);
  ent.alive = true;
  ent.state = ent.isBoss ? 'dormant' : 'idle';
  ent.stateT = 0;
  ent.cooldown = rnd(0.5, 1.2);
  ent.leapCd = 3;
  ent.staggerT = 0;
  ent.aggro = false;
  ent.comboLeft = 0;
  ent.phase2 = false;
  ent.roarDone = false;
  ent.deathT = null;
  ent.moveBlend = 0;
  ent.anim = freshAnim(ent.isBoss ? { dormant: 1 } : {});
  resetRigVisual(ent.rig);
  if (ent.isBoss) ent.rig.group.visible = !bossDefeated;
}
function resetAllEnemies() {
  for (const e of enemies) {
    if (e.isBoss && bossDefeated) continue;
    resetEnemy(e);
  }
  if (bossDefeated) { boss.alive = false; boss.state = 'gone'; boss.rig.group.visible = false; }
  lockedTarget = null;
}

/* ================= player ================= */
const buf = { light: -9, heavy: -9, roll: -9, parry: -9, flask: -9 };
const fresh = (name, win = 0.35) => nowS() - buf[name] < win;
const consume = name => { buf[name] = -9; };
function press(name) { buf[name] = nowS(); }

let camYaw = 0, camPitch = 0.3, camDist = 6.3, distOffset = 0, snapCam = true;
let menuAngle = 0.95; // title vista: ESE looking WNW (cathedral court first, sunset swing follows)
let playerSprinting = false, playerMoving = false;

function getMoveInput() {
  // Keyboard state is physical (see the input section): keydown/keyup drive
  // a Set, press stamps give newest-wins axes, and transition clears
  // (blur / pointer-lock / pause) resync after focus changes. Self-healing
  // here is only the opposite-pair net below.
  let x = 0, f = 0;
  // Opposite-pair heal: both directions of an axis held at once means one
  // keyup was swallowed (focus/pointer-lock transitions eat them). Drop the
  // older press — newest-wins makes it inert anyway, so this can never cost
  // movement, and it stops a stranded key from rooting the player.
  const pairHeal = (a, b) => {
    if (keyHeld(a) && keyHeld(b)) dropKey((keyStamp[a] || 0) < (keyStamp[b] || 0) ? a : b);
  };
  pairHeal('KeyW', 'KeyS'); pairHeal('ArrowUp', 'ArrowDown');
  pairHeal('KeyA', 'KeyD'); pairHeal('ArrowLeft', 'ArrowRight');
  const fwd = keyHeld('KeyW') || keyHeld('ArrowUp'), back = keyHeld('KeyS') || keyHeld('ArrowDown');
  const left = keyHeld('KeyA') || keyHeld('ArrowLeft'), right = keyHeld('KeyD') || keyHeld('ArrowRight');
  const tF = Math.max(keyStamp.KeyW || 0, keyStamp.ArrowUp || 0), tB = Math.max(keyStamp.KeyS || 0, keyStamp.ArrowDown || 0);
  const tL = Math.max(keyStamp.KeyA || 0, keyStamp.ArrowLeft || 0), tR = Math.max(keyStamp.KeyD || 0, keyStamp.ArrowRight || 0);
  f = fwd && back ? (tF >= tB ? 1 : -1) : fwd ? 1 : back ? -1 : 0;
  x = left && right ? (tR >= tL ? 1 : -1) : right ? 1 : left ? -1 : 0;
  x += joy.x; f += -joy.y;
  x += gpInput.x; f += gpInput.f;
  return { x, f };
}
function startRoll() {
  const p = player;
  p.rollDir.copy(p._wish);
  if (p._wishMag < 0.15) {
    p.rollDir.set(-Math.sin(p.facing), 0, -Math.cos(p.facing)); // backward roll when neutral
  } else {
    p.rollDir.normalize();
  }
  p.state = 'roll';
  p.stateT = 0;
  p.anim.attack = null;
  p.anim.rollT = 0;
  p.anim.parryT = -1;
  p.anim.drinkT = -1;
  p.facing = Math.atan2(p.rollDir.x, p.rollDir.z);
  SFX.rollS();
  tmpV.copy(entPos(p)); tmpV.y = 0.25;
  spawnBurst(tmpV, 0x8b93a5, 7, 1.4, 0.4, 2, 0.06);
}
function startParry() {
  const p = player;
  p.state = 'parry';
  p.stateT = 0;
  p.anim.attack = null;
  p.anim.parryT = 0;
  SFX.swing(0.45);
}
function startDrink() {
  const p = player;
  if (p.flask <= 0) return;
  p.flask--;
  refreshFlaskHUD();
  p.state = 'drink';
  p.stateT = 0;
  p.anim.attack = null;
  p.anim.drinkT = 0;
  p.drinkHealed = false;
  SFX.drink();
}
function startLightAttack(step) {
  const p = player;
  p.state = 'attack';
  p.stateT = 0;
  p.attackStep = step;
  p.struck = false;
  p.anim.attack = { t: 0, dur: 0.46, type: 'light', flip: step % 2 ? -1 : 1 };
  p.anim.rollT = -1; p.anim.drinkT = -1; p.anim.parryT = -1; p.anim.victoryT = -1; p.anim.celebrateT = -1;
  SFX.attackCue('light');
}
function startHeavyAttack() {
  const p = player;
  p.state = 'attack';
  p.stateT = 0;
  p.attackStep = 0;
  p.struck = false;
  p.anim.attack = { t: 0, dur: 0.82, type: 'heavy', flip: 1 };
  p.anim.rollT = -1; p.anim.drinkT = -1; p.anim.parryT = -1; p.anim.victoryT = -1; p.anim.celebrateT = -1;
  SFX.attackCue('heavy');
}
function playerStrikeHit() {
  const p = player;
  const atk = p.anim.attack;
  const heavy = atk.type === 'heavy';
  fovKick = heavy ? 7 : 3;
  const dmg = heavy ? 52 : [26, 26, 34][p.attackStep] || 26;
  const range = heavy ? 3.1 : 2.9;
  facingVec(p, tmpV); // player facing
  let anyHit = false;
  for (const ent of enemies) {
    if (!ent.alive || ['dormant', 'waking', 'dead', 'gone'].includes(ent.state)) continue;
    const ep = entPos(ent), pp = entPos(p);
    const d = distXZ(pp, ep);
    if (d > range + ent.radius) continue;
    const cos = d > 0.001 ? ((ep.x - pp.x) / d) * tmpV.x + ((ep.z - pp.z) / d) * tmpV.z : 1;
    if (cos < 0.15) continue;
    chestPos(ent, tmpV2);
    damageEnemy(ent, dmg, heavy, tmpV2, tmpV, anyHit ? { quiet: true } : {});
    anyHit = true;
  }
  if (anyHit) {
    hitstopT = Math.max(hitstopT, heavy ? 0.06 : 0.035);
    shake += heavy ? 0.34 : 0.13;
    camPunch = Math.max(camPunch, heavy ? 0.85 : 0.4);
  } else if (p.rig.swordTip) {
    p.rig.swordTip.getWorldPosition(tmpV2);
    spawnBurst(tmpV2, 0xcfd8e6, 4, 1.1, 0.28, 0.5, 0.045);
  }
}

const _prevPos = new THREE.Vector3();
function updatePlayerFeelings(dt) {
  const p = player, A = p.anim, pp = entPos(p);
  const k = Math.min(1, dt * 4);
  // exhaustion + worry drive the additive feeling layers in the pose driver
  const exT = p.exhausted ? 1 : (p.stamina < p.maxStamina * 0.12 ? 0.55 : 0);
  A.exhaust += (exT - (A.exhaust || 0)) * Math.min(1, dt * 3.2);
  const hpFrac = p.maxHp > 0 ? p.hp / p.maxHp : 1;
  const woT = (hpFrac > 0 && hpFrac < 0.3) ? (0.3 - hpFrac) / 0.3 : 0;
  A.worry += (woT - (A.worry || 0)) * k;
  if (!resting) A.restSit += (0 - (A.restSit || 0)) * k;
  if (A.victoryT != null && A.victoryT >= 0) { A.victoryT += dt / 1.4; if (A.victoryT > 1) A.victoryT = -1; }
  if (A.celebrateT != null && A.celebrateT >= 0) { A.celebrateT += dt / 1.1; if (A.celebrateT > 1) A.celebrateT = -1; }
  // ---- the knight notices things: his head turns toward what matters ----
  let tx = null, tz = null, td = 1e9;
  const consider = (x, z, maxD) => { const dx = x - pp.x, dz = z - pp.z, d = Math.hypot(dx, dz); if (d < maxD && d < td) { td = d; tx = x; tz = z; } }; // no per-frame allocation
  if (lockedTarget && lockedTarget.alive) consider(entPos(lockedTarget).x, entPos(lockedTarget).z, 17);
  for (const e of enemies) if (e.alive && e.aggro) consider(entPos(e).x, entPos(e).z, 13);
  if (stain) consider(stain.pos.x, stain.pos.z, 9);
  consider(BONFIRE_POS.x, BONFIRE_POS.z, 8);
  consider(FALLEN_POS.x, FALLEN_POS.z, 10);
  let yawT = 0, pitchT = 0;
  if (tx != null) {
    const rel = angleDiff(p.facing, Math.atan2(tx - pp.x, tz - pp.z));
    yawT = clamp(rel, -0.72, 0.72) * clamp(1 - td / 18, 0.25, 1);
    pitchT = resting ? 0.3 : 0.06;
  } else if (p.state === 'idle' && !resting) {
    yawT = Math.sin(rawTime * 0.37) * 0.2 + Math.sin(rawTime * 0.83 + 1.7) * 0.08; // long-idle looking around
  }
  if (resting) yawT = 0;
  A.headYaw += (yawT - (A.headYaw || 0)) * Math.min(1, dt * 5);
  A.headPitch = (A.headPitch || 0) + (pitchT - (A.headPitch || 0)) * Math.min(1, dt * 5);
}
function updatePlayer(dt) {
  const p = player;
  const A = p.anim;
  const pp = entPos(p);
  A.flash = Math.max(0, A.flash - dt * 3.2);
  A.hurt = Math.max(0, A.hurt - dt * 4);

  if (p.state === 'dead') {
    p.deathT += dt;
    A.deathT = p.deathT;
    A.speed = 0;
    animateHumanoid(p, dt, rawTime);
    return;
  }
  if (resting) {
    A.speed = 0;
    A.restSit = Math.min(1, (A.restSit || 0) + dt * 1.6);
    updatePlayerFeelings(dt);
    animateHumanoid(p, dt, rawTime);
    return;
  }

  p.stateT += dt;
  _prevPos.copy(pp);
  // State watchdog: no action state may outlive its wall-clock budget. If the
  // scaled clock ever stalls (hitstop/slow-mo edge case), force recovery to
  // idle instead of freezing mid-animation forever.
  {
    const st = p.state;
    if (p._stateName !== st) { p._stateName = st; p._stateWall0 = performance.now(); }
    const budget = st === 'attack' && A.attack ? A.attack.dur : st === 'roll' ? 0.55 : st === 'drink' ? 1.05 : st === 'parry' ? 0.38 : st === 'hurt' ? 0.34 : 0;
    if (budget > 0 && performance.now() - (p._stateWall0 || 0) > (budget + 0.6) * 1000) {
      p.state = 'idle'; p.stateT = 0;
      A.attack = null; A.rollT = -1; A.drinkT = -1; A.parryT = -1;
    }
  }
  if (!Number.isFinite(p.stateT)) p.stateT = 0;

  // wish direction (camera-relative)
  const inp = getMoveInput();
  const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
  const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
  let wx = rightX * inp.x + fwdX * inp.f;
  let wz = rightZ * inp.x + fwdZ * inp.f;
  const wLen = Math.hypot(wx, wz);
  p._wishMag = wLen;
  if (wLen > 0.001) { p._wish.set(wx / wLen, 0, wz / wLen); } else p._wish.set(0, 0, 0);
  const wishMag = Math.min(1, wLen);
  const moving = wishMag > 0.15;
  playerMoving = moving;

  if (!p._targetVel) p._targetVel = new THREE.Vector3();
  const vel = p._targetVel.set(0, 0, 0); // desired velocity; p._vel is the smoothed actual velocity
  const sprintKey = keyHeld('ShiftLeft') || keyHeld('ShiftRight') || gpInput.sprint || (touchMode && Math.hypot(joy.x, joy.y) > 0.92);

  switch (p.state) {
    case 'roll': {
      const prog = clamp(p.stateT / 0.55, 0, 1);
      A.rollT = prog;
      const sp = 8.8 * (1 - prog * 0.4);
      vel.copy(p.rollDir).multiplyScalar(sp);
      if (prog >= 1) { p.state = 'idle'; p.stateT = 0; A.rollT = -1; }
      break;
    }
    case 'attack': {
      const atk = A.attack;
      if (!atk) { p.state = 'idle'; break; }
      atk.t += dt;
      // locomotion while attacking: small steps + forward lunge at strike
      vel.copy(p._wish).multiplyScalar(wishMag * 1.5);
      const sAt = (STRIKE_AT[atk.type] || 0.5) * atk.dur;
      if (atk.t > sAt - 0.09 && atk.t < sAt + 0.1) {
        facingVec(p, tmpV);
        vel.addScaledVector(tmpV, atk.type === 'heavy' ? 3.2 : 2.3);
      }
      if (!p.struck && atk.t >= sAt) {
        p.struck = true;
        SFX.swing(1, atk.type === 'heavy', atk.type);
        playerStrikeHit();
      }
      const frac = atk.t / atk.dur;
      // roll-cancel out of recovery
      if (frac > 0.45 && fresh('roll', 0.3)) {
        consume('roll');
        if (spendStamina(22)) startRoll(); else denyFeedback();
        break;
      }
      // light combo chain
      if (atk.type === 'light' && frac > 0.55 && fresh('light', 0.35)) {
        consume('light');
        if (spendStamina(16)) { startLightAttack(Math.min(p.attackStep + 1, 2)); break; }
        denyFeedback();
      }
      if (atk.t >= atk.dur) {
        p.state = 'idle';
        p.stateT = 0;
        A.attack = null;
      }
      break;
    }
    case 'drink': {
      const prog = clamp(p.stateT / 1.05, 0, 1);
      A.drinkT = prog;
      vel.copy(p._wish).multiplyScalar(wishMag * 1.7);
      if (!p.drinkHealed && p.stateT > 0.4) {
        p.drinkHealed = true;
        p.healRemaining = Math.min(145, p.maxHp - p.hp);
        SFX.heal();
      }
      if (prog >= 1) { p.state = 'idle'; p.stateT = 0; A.drinkT = -1; }
      break;
    }
    case 'parry': {
      const prog = clamp(p.stateT / 0.38, 0, 1);
      A.parryT = prog;
      vel.copy(p._wish).multiplyScalar(wishMag * 1.1);
      if (p.stateT > 0.16 && fresh('roll', 0.3)) {
        consume('roll');
        if (spendStamina(22)) startRoll(); else denyFeedback();
        break;
      }
      if (prog >= 1) { p.state = 'idle'; p.stateT = 0; A.parryT = -1; }
      break;
    }
    case 'hurt': {
      if (p.stateT > 0.34) { p.state = 'idle'; p.stateT = 0; }
      break;
    }
    default: { // idle / move — action polling
      const sprinting = sprintKey && moving && !p.exhausted && p.stamina > 1;
      playerSprinting = sprinting;
      const lockStrafe = lockedTarget ? 0.92 : 1;
      const sp = (sprinting ? 6.7 : 4.3) * lockStrafe;
      vel.copy(p._wish).multiplyScalar(wishMag * sp);
      if (sprinting) {
        p.stamina = Math.max(0, p.stamina - 13 * dt);
        p.staminaDelay = Math.max(p.staminaDelay, 0.1);
        if (p.stamina <= 0) p.exhausted = true;
      }
      if (fresh('roll')) {
        consume('roll');
        if (spendStamina(22)) startRoll(); else denyFeedback();
      } else if (fresh('parry')) {
        consume('parry');
        if (spendStamina(6)) startParry(); else denyFeedback();
      } else if (fresh('flask')) {
        consume('flask');
        if (p.flask <= 0) { toast('NO FLASK REMAINING', 900); SFX.deny(); }
        else if (p.hp < p.maxHp) startDrink();
      } else if (fresh('light')) {
        consume('light');
        if (spendStamina(16)) startLightAttack(0); else denyFeedback();
      } else if (fresh('heavy')) {
        consume('heavy');
        if (spendStamina(28)) startHeavyAttack(); else denyFeedback();
      }
      if (p.state !== 'idle' && p.state !== 'attack') playerSprinting = false;
      break;
    }
  }
  if (p.state !== 'idle') playerSprinting = false;

  // integrate + knockback. Velocity is accelerated rather than assigned so
  // starts, stops, turns and attack lunges gain/lose momentum over a few
  // frames; rolls intentionally use a much faster response rate.
  const accelRate = p.state === 'roll' ? 24 : 11;
  if (!Number.isFinite(p._vel.x + p._vel.z + vel.x + vel.z)) { p._vel.set(0, 0, 0); vel.set(0, 0, 0); }
  p._vel.lerp(vel, 1 - Math.exp(-accelRate * dt));
  pp.x += (p._vel.x + p.kb.x) * dt;
  pp.z += (p._vel.z + p.kb.z) * dt;
  p.kb.multiplyScalar(Math.exp(-6 * dt));
  if (!Number.isFinite(pp.x) || !Number.isFinite(pp.z)) { // poisoned position: respawn at bonfire
    pp.set(BONFIRE_POS.x, 0, BONFIRE_POS.z + 3);
    p._vel.set(0, 0, 0); p.kb.set(0, 0, 0);
  }

  // facing
  if (lockedTarget && lockedTarget.alive && p.state !== 'roll') {
    const tp = entPos(lockedTarget);
    const ang = Math.atan2(tp.x - pp.x, tp.z - pp.z);
    p.facing = angleLerp(p.facing, ang, 1 - Math.exp(-13 * dt));
  } else if (p.state !== 'roll' && wishMag > 0.2) {
    const ang = Math.atan2(p._vel.x, p._vel.z);
    p.facing = angleLerp(p.facing, ang, 1 - Math.exp(-11 * dt));
  }
  p.rig.group.rotation.y = p.facing;

  resolveCollisions(pp, p.radius);

  // stamina regen
  if (p.staminaDelay > 0) p.staminaDelay -= dt;
  else if (!playerSprinting) p.stamina = Math.min(p.maxStamina, p.stamina + staminaRegenRate() * dt);
  if (p.exhausted && p.stamina > p.maxStamina * 0.28) p.exhausted = false;

  // actual speed (for animation) + footsteps
  const instSpeed = dt > 0.0001 ? Math.hypot(pp.x - _prevPos.x, pp.z - _prevPos.z) / dt : 0;
  A.speed = lerp(A.speed || 0, clamp(instSpeed, 0, 9), Math.min(1, dt * 10));
  // Pin watchdog: commanded velocity is up but displacement is ~zero for
  // ~0.45 s — wedged on geometry. Nudge out along the wish direction.
  // NEVER clear held keys here: auto-repeat is not guaranteed (slow OS
  // repeat rates, embeds), so wiping keys mid-hold rooted the player until
  // a manual re-press — the recurring "WASD dies after a kill" bug, since
  // kills often end with the player pushing into the enemy/pillar.
  if (p.state === 'idle' && wishMag > 0.15 && instSpeed < 0.1 && Math.hypot(p._vel.x, p._vel.z) > 1.2) {
    p._pinT = (p._pinT || 0) + dt;
    if (p._pinT > 0.45) {
      p._pinT = -0.75; // cooldown between nudges
      pp.x += p._wish.x * 0.35; pp.z += p._wish.z * 0.35;
      resolveCollisions(pp, p.radius);
    }
  } else p._pinT = 0;
  if (A.speed > 1.2 && p.state === 'idle') {
    const stepIdx = Math.floor(p.walkPhase / Math.PI);
    if (stepIdx !== p.lastStep) {
      p.lastStep = stepIdx; SFX.step(clamp(A.speed / 4.5, 0.45, 1.25));
      if (A.speed > 3) { tmpV.set(pp.x, 0.15, pp.z); spawnBurst(tmpV, 0x8b93a5, 4, 0.9, 0.45, 1.2, 0.09); }
    }
  }

  // flask healing over time
  if (p.healRemaining > 0) {
    const amt = Math.min(p.healRemaining, 115 * dt);
    p.hp = Math.min(p.maxHp, p.hp + amt);
    p.healRemaining -= amt;
    p.healSparkT -= dt;
    if (p.healSparkT <= 0) {
      p.healSparkT = 0.16;
      chestPos(p, tmpV);
      spawnBurst(tmpV, 0xffc26e, 3, 0.8, 0.55, -1.6, 0.06);
    }
  }

  updatePlayerFeelings(dt);
  animateHumanoid(p, dt, rawTime);
}

/* ================= death / respawn / rest ================= */
function die() {
  if (gameState === 'dead') return;
  gameState = 'dead';
  document.body.classList.remove('playing');
  player.state = 'dead';
  player.deathT = 0;
  player.anim.attack = null;
  player.anim.speed = 0;
  for (const e of enemies) { e.anim.attack = null; e.anim.tele = false; e.anim.speed = 0; }
  SFX.deathSting();
  slowmo(0.25, 0.9);
  shake += 0.6;
  hideBossBar();
  ui.prompt.classList.remove('show');
  ui.interactBtn.classList.remove('show');

  const lost = player.souls;
  const hadStain = !!stain;
  if (lost > 0) {
    stain = { amount: lost, pos: entPos(player).clone() };
    stainGroup.position.set(stain.pos.x, 0.04, stain.pos.z);
    stainGroup.visible = true;
  } else {
    stain = null;
    stainGroup.visible = false;
  }
  player.souls = 0;
  updateSoulsHUD(true);
  ui.deathSub.textContent = lost > 0 ? `YOU DROPPED ${lost.toLocaleString('en-US')} SOULS`
    : hadStain ? 'YOUR BLOODSTAIN WAS CLAIMED BY THE ASH' : '';
  saveGame();
  setTimeout(() => ui.death.classList.add('show'), 750);
  setTimeout(() => { if (gameState === 'dead') ui.fade.classList.add('on'); }, 2700);
  setTimeout(() => {
    if (gameState !== 'dead') return;
    respawnPlayer();
    ui.death.classList.remove('show');
    ui.fade.classList.remove('on');
  }, 3450);
}
function respawnPlayer() {
  const p = player;
  pp0.copy(SPAWN_POS);
  entPos(p).copy(pp0);
  p.facing = Math.PI;
  p.rig.group.rotation.y = Math.PI;
  p.hp = p.maxHp;
  p.stamina = p.maxStamina;
  p.exhausted = false;
  p.flask = p.maxFlask;
  refreshFlaskHUD();
  p.state = 'idle';
  p.stateT = 0;
  p.kb.set(0, 0, 0);
  p._vel.set(0, 0, 0);
  if (p._targetVel) p._targetVel.set(0, 0, 0);
  p.healRemaining = 0;
  p.anim = freshAnim();
  resetRigVisual(p.rig);
  resetAllEnemies();
  camYaw = 0; camPitch = 0.3; camDist = 6.3; distOffset = 0;
  snapCam = true;
  gameState = 'playing';
  document.body.classList.add('playing');
  if (!touchMode) requestLockDesktop();
}
const pp0 = new THREE.Vector3();
function renderBonfire() {
  $('bonfireSouls').textContent = player.souls.toLocaleString('en-US');
  const fmtRegen = v => (Math.round(v * 10) / 10).toString();
  const setRow = (track, lvId, descId, btnId, descNow, descNext) => {
    const lv = upgrades[track];
    $(lvId).textContent = lv >= UPGRADE_MAX ? '· MAX' : `· Lv ${lv}/${UPGRADE_MAX}`;
    $(descId).textContent = lv >= UPGRADE_MAX ? descNow : descNext;
    const btn = $(btnId);
    const cost = upgradeCost(track);
    btn.disabled = cost === null || player.souls < cost;
    btn.textContent = cost === null ? 'MAXED' : `◆ ${cost.toLocaleString('en-US')}`;
  };
  setRow('vigor', 'upgVigorLv', 'upgVigorDesc', 'buyVigor',
    `Health ${playerMaxHp()}`, `Health ${playerMaxHp()} → ${playerMaxHp() + VIGOR_PER}`);
  setRow('endurance', 'upgEndLv', 'upgEndDesc', 'buyEndurance',
    `Energy ${playerMaxStamina()} · Regen ${fmtRegen(staminaRegenRate())}/s`,
    `Energy ${playerMaxStamina()} → ${playerMaxStamina() + ENDURANCE_PER} · Regen ${fmtRegen(staminaRegenRate())} → ${fmtRegen(staminaRegenRate() + 1.5)}/s`);
  const dmgNow = Math.round((swordDamageMul() - 1) * 100);
  setRow('strength', 'upgStrLv', 'upgStrDesc', 'buyStrength',
    `Sword damage +${dmgNow}%`, `Sword damage +${dmgNow}% → +${dmgNow + Math.round(STRENGTH_PER * 100)}%`);
}
function buyUpgrade(track) {
  if (!bonfireOpen) return;
  const cost = upgradeCost(track);
  if (cost === null) { toast('ALREADY AT MAX', 1000); SFX.deny(); return; }
  if (player.souls < cost) { toast('NOT ENOUGH SOULS', 1200); SFX.deny(); return; }
  player.souls -= cost;
  upgrades[track]++;
  applyPlayerStats(true); // the fire soothes you whole at the new limits
  player.flask = player.maxFlask;
  refreshFlaskHUD();
  saveGame();
  updateSoulsHUD(true);
  renderBonfire();
  SFX.pickup();
  player.anim.celebrateT = 0; // the fire accepts the offering; he raises his sword
  chestPos(player, tmpV);
  spawnBurst(tmpV, 0xffc26e, 22, 3.2, 0.8, -1.2, 0.07);
  toast(`${track.toUpperCase()} UPGRADED`, 1300);
}
function openBonfire() {
  if (gameState !== 'playing' || player.state === 'dead') return;
  if (distXZ(entPos(player), BONFIRE_POS) > 3.6) return;
  SFX.init(); SFX.resume();
  resting = true;
  bonfireOpen = true;
  player.facing = Math.atan2(BONFIRE_POS.x - entPos(player).x, BONFIRE_POS.z - entPos(player).z);
  player.rig.group.rotation.y = player.facing; // he sits facing the fire
  document.body.classList.add('bonfireOpen');
  clearKeys();
  joy.x = 0; joy.y = 0; joyId = null; joyBase.style.display = 'none';
  ui.prompt.classList.remove('show');
  ui.interactBtn.classList.remove('show');
  promptShown = false;
  ui.fade.classList.add('on');
  SFX.restChord();
  if (!touchMode && document.pointerLockElement) {
    suppressLockPause = true; // unlocking for the menu must not pause the game
    document.exitPointerLock?.();
  }
  setTimeout(() => {
    if (!bonfireOpen) return; // closed during the fade — cancel the rest
    applyPlayerStats(true);
    player.flask = player.maxFlask;
    refreshFlaskHUD();
    resetAllEnemies();
    saveGame();
    if (firstRest) {
      firstRest = false;
      showBanner('BONFIRE LIT', 'REST, ASHEN ONE — SPEND SOULS TO GROW STRONGER', 3000);
      saveGame();
    } else {
      toast('RESTED — THE FALLEN STIR AGAIN', 2000);
    }
    ui.fade.classList.remove('on');
    renderBonfire();
    $('bonfireScreen').classList.remove('hidden');
  }, 650);
}
function closeBonfire() {
  if (!bonfireOpen) return;
  bonfireOpen = false;
  resting = false;
  $('bonfireScreen').classList.add('hidden');
  document.body.classList.remove('bonfireOpen');
  ui.fade.classList.remove('on');
  clearKeys();
  if (!touchMode) requestLockDesktop();
}
function restAtBonfire() {
  if (bonfireOpen) { closeBonfire(); return; }
  openBonfire();
}
function nearShortcutGate() {
  return !shortcutOpen && distXZ(entPos(player), SHORTCUT_POS) < 2.8;
}
function openShortcut() {
  if (shortcutOpen) return;
  shortcutOpen = true;
  applyShortcutState(false);
  SFX.chain(0.3, 0.85);
  SFX.stoneSettle(-0.2, 0.8);
  shake += 0.35;
  player.anim.victoryT = 0;
  chestPos(player, tmpV);
  spawnBurst(tmpV, 0xbfae94, 26, 2.6, 0.7, 3.2, 0.08);
  toast('SHORTCUT OPENED — THE WAY BACK IS SHORT', 2800);
  saveGame();
}
function interactAction() {
  if (nearShortcutGate()) openShortcut();
  else restAtBonfire();
}
$('buyVigor').addEventListener('click', () => buyUpgrade('vigor'));
$('buyEndurance').addEventListener('click', () => buyUpgrade('endurance'));
$('buyStrength').addEventListener('click', () => buyUpgrade('strength'));
$('btnLeaveBonfire').addEventListener('click', closeBonfire);
function showVictory() {
  gameState = 'victory';
  document.body.classList.remove('playing');
  player.anim.attack = null;
  if (player.state === 'attack') player.state = 'idle';
  suppressLockPause = true;
  document.exitPointerLock?.();
  $('btnNG').textContent = `BEGIN JOURNEY ${cycle + 1}`;
  $('victoryScreen').classList.remove('hidden');
}

/* ================= separation ================= */
function separationPass() {
  const pp = entPos(player);
  for (const ent of enemies) {
    if (!ent.alive) continue;
    const ep = entPos(ent);
    let d = distXZ(pp, ep);
    const min = player.radius + ent.radius;
    if (d < min && d > 0.0001) {
      const push = (min - d);
      const dx = (pp.x - ep.x) / d, dz = (pp.z - ep.z) / d;
      if (ent.isBoss) { pp.x += dx * push * 0.85; pp.z += dz * push * 0.85; ep.x -= dx * push * 0.15; ep.z -= dz * push * 0.15; }
      else { pp.x += dx * push * 0.5; pp.z += dz * push * 0.5; ep.x -= dx * push * 0.5; ep.z -= dz * push * 0.5; }
    }
  }
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      if (!b.alive) continue;
      const pa = entPos(a), pb = entPos(b);
      const d = distXZ(pa, pb);
      const min = a.radius + b.radius;
      if (d < min && d > 0.0001) {
        const push = (min - d) * 0.5;
        const dx = (pb.x - pa.x) / d, dz = (pb.z - pa.z) / d;
        const wa = a.isBoss ? 0.15 : 0.5, wb = b.isBoss ? 0.15 : 0.5;
        pa.x -= dx * push * wa * 2 * 0.5; pa.z -= dz * push * wa * 2 * 0.5;
        pb.x += dx * push * wb * 2 * 0.5; pb.z += dz * push * wb * 2 * 0.5;
      }
    }
  }
  for (const ent of enemies) if (ent.alive) resolveCollisions(entPos(ent), ent.radius);
  resolveCollisions(pp, player.radius);
}

/* ================= lock-on ================= */
function isLockable(ent) {
  return ent.alive && !['dormant', 'waking', 'dead', 'gone'].includes(ent.state);
}
function toggleLock() {
  if (gameState !== 'playing') return;
  if (lockedTarget) { lockedTarget = null; SFX.lockS(); return; }
  const pp = entPos(player);
  const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
  let best = null, bestScore = -Infinity;
  for (const ent of enemies) {
    if (!isLockable(ent)) continue;
    const ep = entPos(ent);
    const d = distXZ(pp, ep);
    if (d > 24) continue;
    const cos = d > 0.001 ? ((ep.x - pp.x) / d) * fwdX + ((ep.z - pp.z) / d) * fwdZ : 1;
    const score = cos * 2 - d * 0.02;
    if (cos > 0.1 && score > bestScore) { bestScore = score; best = ent; }
  }
  if (!best) { // fallback: nearest in range
    let bd = 1e9;
    for (const ent of enemies) {
      if (!isLockable(ent)) continue;
      const d = distXZ(pp, entPos(ent));
      if (d < 13 && d < bd) { bd = d; best = ent; }
    }
  }
  if (best) {
    lockedTarget = best;
    SFX.lockS();
    setAggro(best);
  }
}
function updateLockMarker(dt) {
  if (lockedTarget && (!lockedTarget.alive || distXZ(entPos(player), entPos(lockedTarget)) > 27)) lockedTarget = null;
  if (!lockedTarget) { lockMarker.visible = false; return; }
  const ep = entPos(lockedTarget);
  lockMarker.position.set(ep.x, (lockedTarget.rig.group.scale.y * 2.42) + Math.sin(rawTime * 5) * 0.06, ep.z);
  lockMarker.rotation.y += dt * 3.2;
  lockMarker.rotation.x += dt * 1.6;
  const s = 1 + Math.sin(rawTime * 6) * 0.13;
  lockMarker.scale.setScalar(s);
  lockMarker.visible = true;
}

/* ================= camera ================= */
function updateCamera(dt) {
  if (gameState === 'menu') {
    menuAngle += dt * 0.1;
    tmpV.set(Math.sin(menuAngle) * 17, 6.2 + Math.sin(rawTime * 0.12) * 1.2, Math.cos(menuAngle) * 17 - 2);
    camera.position.lerp(tmpV, 1 - Math.exp(-dt * 2));
    camera.lookAt(-2, 2.2, -4); // bias west: gate/bell-tower side enters the frame sooner
    return;
  }
  const pp = entPos(player);
  let targetDist = 6.3 + distOffset;
  if (lockedTarget && lockedTarget.alive) {
    const tp = entPos(lockedTarget);
    const dx = tp.x - pp.x, dz = tp.z - pp.z;
    const len = Math.hypot(dx, dz) || 1;
    const desiredYaw = Math.atan2(-dx / len, -dz / len);
    camYaw = angleLerp(camYaw, desiredYaw, 1 - Math.exp(-dt * 3.6));
    camPitch = lerp(camPitch, 0.34, 1 - Math.exp(-dt * 3));
    targetDist = 7.1 + distOffset;
  } else if (playerSprinting && playerMoving) {
    targetDist = 6.9 + distOffset;
  }
  targetDist -= camPunch * 0.55; // impact push-in
  camDist = lerp(camDist, targetDist, 1 - Math.exp(-dt * 3));
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  tmpV.set(
    pp.x + Math.sin(camYaw) * cp * camDist,
    pp.y + 1.62 + sp * camDist,
    pp.z + Math.cos(camYaw) * cp * camDist
  );
  tmpV.y = Math.max(tmpV.y, 0.65);
  if (snapCam) { camera.position.copy(tmpV); snapCam = false; }
  else camera.position.lerp(tmpV, 1 - Math.exp(-dt * 13));

  // look target (blend toward locked enemy's chest)
  tmpV2.set(pp.x, pp.y + 1.55, pp.z);
  if (lockedTarget && lockedTarget.alive) {
    chestPos(lockedTarget, tmpV3);
    tmpV2.lerp(tmpV3, 0.38);
  }
  if (shake > 0.002) {
    // Trauma-based shake: amplitude = trauma^2 (clamped), so small knocks stay
    // subtle and stacked punishment caps out — layered sines, not white jitter.
    const shCap = Math.min(shake, 1.15);
    const shA = shCap * shCap;
    const st = rawTime * 52;
    tmpV2.x += (Math.sin(st * 1.31) + Math.sin(st * 2.73) * 0.55) * shA * 0.30;
    tmpV2.y += Math.sin(st * 1.73 + 1.3) * shA * 0.24 - camPunch * 0.16;
    tmpV2.z += Math.cos(st * 1.13 + 0.6) * shA * 0.26;
  }
  camera.lookAt(tmpV2);

  fovKick *= Math.exp(-dt * 6);
  const targetFov = 62 + ((playerSprinting && playerMoving) ? 3 : 0) + fovKick;
  const nf = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 8));
  if (Math.abs(nf - camera.fov) > 0.02) { camera.fov = nf; camera.updateProjectionMatrix(); }
}

/* ================= prompts & pickups ================= */
let promptShown = false;
let enteredFields = false;
function updatePrompt() {
  const pp = entPos(player);
  if (!enteredFields && pp.x < -ARENA_LIM - 1) {
    enteredFields = true;
    toast('ASHEN FIELDS — THE DEAD LANDS WEST', 2800);
  }
  const nearGate = nearShortcutGate();
  const near = (distXZ(pp, BONFIRE_POS) < 3.6 && !resting) || nearGate;
  if (near !== promptShown) {
    promptShown = near;
    ui.prompt.classList.toggle('show', near);
    ui.interactBtn.classList.toggle('show', near && touchMode);
  }
  if (near) {
    refreshPromptText(nearGate);
    $('interactLabel').textContent = nearGate ? 'OPEN GATE' : 'BONFIRE';
  }
  if (stain && distXZ(entPos(player), stain.pos) < 1.6) {
    const amt = stain.amount;
    stain = null;
    stainGroup.visible = false;
    SFX.stain();
    player.anim.victoryT = 0; // he breathes again where he fell
    toast('SOULS RECOVERED', 1600);
    addSouls(amt, stainGroup.position);
  }
}

/* ================= input: keyboard & mouse ================= */
const keys = new Set(); // physically-down keys (best knowledge)
const keyStamp = {}; // code -> press sequence # (set on absent->present only)
const keySeen = {}; // code -> last keydown time incl. auto-repeat (liveness proof)
const keyRepeated = new Set(); // codes that have produced auto-repeat events
let keySeq = 0;
function dropKey(code) {
  keys.delete(code);
  delete keyStamp[code]; delete keySeen[code]; keyRepeated.delete(code);
}
function clearKeys() {
  keys.clear(); keyRepeated.clear();
  for (const k in keyStamp) delete keyStamp[k];
  for (const k in keySeen) delete keySeen[k];
}
function keyHeld(code) {
  if (!keys.has(code)) return false;
  // Liveness expiry applies ONLY to keys that have auto-repeated: a keyup
  // swallowed at a focus transition stops repeats forever, so that stranded
  // entry expires instead of haunting input. Keys in environments without
  // auto-repeat (slow OS repeat rates, embeds) are trusted as physical —
  // the previous unconditional 3 s expiry silently dropped genuinely held
  // keys there, rooting the player mid-walk.
  if (keyRepeated.has(code) && performance.now() - (keySeen[code] || 0) > 3000) {
    dropKey(code);
    return false;
  }
  return true;
}
let locked = false;
function requestLockDesktop() {
  if (touchMode || gameState === 'menu') return;
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => {});
  } catch (e) { /* cooldown — click canvas to retry */ }
}
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) keyRepeated.add(e.code);
  else if (!keys.has(e.code)) keyStamp[e.code] = ++keySeq; // press order for newest-wins axes
  keys.add(e.code);
  keySeen[e.code] = performance.now();
  if (e.repeat) return;
  if (gameState === 'menu' && (e.code === 'Enter' || e.code === 'Space')) { SFX.init(); startGame(); return; }
  if (e.code === 'KeyP') {
    if (bonfireOpen) { closeBonfire(); return; }
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
    return;
  }
  if (gameState !== 'playing') return;
  if (bonfireOpen) { // menu input only — never queue combat behind the panel
    if (e.code === 'KeyE' || e.code === 'Escape') closeBonfire();
    else if (e.code === 'Digit1') buyUpgrade('vigor');
    else if (e.code === 'Digit2') buyUpgrade('endurance');
    else if (e.code === 'Digit3') buyUpgrade('strength');
    return;
  }
  switch (e.code) {
    case 'Space': press('roll'); break;
    case 'KeyF': press('parry'); break;
    case 'KeyR': press('flask'); break;
    case 'KeyQ': toggleLock(); break;
    case 'KeyE': interactAction(); break;
    case 'KeyJ': press('light'); break;
    case 'KeyK': press('heavy'); break;
  }
});
addEventListener('keyup', e => dropKey(e.code));
addEventListener('blur', () => clearKeys());

let dragging = false, dragMoved = 0, lastMX = 0, lastMY = 0;
canvas.addEventListener('mousedown', e => {
  if (gameState !== 'playing' || touchMode) return;
  if (locked) {
    if (e.button === 0) press('light');
    else if (e.button === 2) press('heavy');
    e.preventDefault();
    return;
  }
  dragging = true;
  dragMoved = 0;
  lastMX = e.clientX; lastMY = e.clientY;
});
addEventListener('mousemove', e => {
  if (locked && gameState === 'playing') {
    camYaw -= e.movementX * 0.0023;
    camPitch = clamp(camPitch + e.movementY * 0.0023, -0.18, 1.15);
  } else if (dragging) {
    const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    camYaw -= dx * 0.005;
    camPitch = clamp(camPitch + dy * 0.005, -0.18, 1.15);
    lastMX = e.clientX; lastMY = e.clientY;
  }
});
addEventListener('mouseup', e => {
  if (dragging && dragMoved < 6 && gameState === 'playing' && !locked && !touchMode && e.target === canvas) {
    requestLockDesktop();
  }
  dragging = false;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => {
  if (gameState === 'playing') distOffset = clamp(distOffset + e.deltaY * 0.01, -1.6, 2.6);
}, { passive: true });
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) suppressLockPause = false;
  else {
    clearKeys(); // keyups during the lock transition can be swallowed — resync now
    if (gameState === 'playing' && startedOnce && !touchMode && !suppressLockPause && !bonfireOpen) pauseGame();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameState === 'playing') pauseGame();
});

/* ================= input: touch ================= */
const joy = { x: 0, y: 0 };
let joyId = null, joyBaseX = 0, joyBaseY = 0;
const joyZone = $('joyZone'), joyBase = $('joyBase'), joyStick = $('joyStick');
joyZone.addEventListener('pointerdown', e => {
  enableTouchMode();
  if (joyId !== null) return;
  joyId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  joyBaseX = e.clientX; joyBaseY = e.clientY;
  joyBase.style.display = 'block';
  joyBase.style.left = joyBaseX + 'px';
  joyBase.style.top = joyBaseY + 'px';
  moveJoy(e);
  e.preventDefault();
});
function moveJoy(e) {
  let dx = e.clientX - joyBaseX, dy = e.clientY - joyBaseY;
  const len = Math.hypot(dx, dy);
  const max = 52;
  if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
  joy.x = dx / max;
  joy.y = dy / max;
  joyStick.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
}
joyZone.addEventListener('pointermove', e => { if (e.pointerId === joyId) moveJoy(e); });
function endJoy(e) {
  if (e.pointerId !== joyId) return;
  joyId = null;
  joy.x = 0; joy.y = 0;
  joyBase.style.display = 'none';
  joyStick.style.transform = 'translate(-50%,-50%)';
}
joyZone.addEventListener('pointerup', endJoy);
joyZone.addEventListener('pointercancel', endJoy);

let camTouchId = null, camLastX = 0, camLastY = 0;
const camZone = $('camZone');
camZone.addEventListener('pointerdown', e => {
  enableTouchMode();
  if (camTouchId !== null) return;
  camTouchId = e.pointerId;
  camZone.setPointerCapture(e.pointerId);
  camLastX = e.clientX; camLastY = e.clientY;
  e.preventDefault();
});
camZone.addEventListener('pointermove', e => {
  if (e.pointerId !== camTouchId) return;
  const dx = e.clientX - camLastX, dy = e.clientY - camLastY;
  camYaw -= dx * 0.0048;
  camPitch = clamp(camPitch + dy * 0.0048, -0.18, 1.15);
  camLastX = e.clientX; camLastY = e.clientY;
});
function endCam(e) { if (e.pointerId === camTouchId) camTouchId = null; }
camZone.addEventListener('pointerup', endCam);
camZone.addEventListener('pointercancel', endCam);
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') enableTouchMode(); }, { passive: true });

function bindBtn(id, fn) {
  const el = $(id);
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    enableTouchMode();
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 140);
    fn();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, () => el.classList.remove('active')));
}
bindBtn('btnAtk', () => press('light'));
bindBtn('btnHvy', () => press('heavy'));
bindBtn('btnRoll', () => press('roll'));
bindBtn('btnParry', () => press('parry'));
bindBtn('btnFlask', () => press('flask'));
bindBtn('btnLock', () => toggleLock());
bindBtn('btnInteract', () => interactAction());
bindBtn('btnPauseT', () => {
  if (gameState === 'playing') pauseGame();
  else if (gameState === 'paused') resumeGame();
});

/* ================= input: gamepad ================= */
const gpInput = { x: 0, f: 0, sprint: false };
const gpPrev = new Array(16).fill(false);
function pollGamepad(dt) {
  gpInput.x = 0; gpInput.f = 0; gpInput.sprint = false;
  const gp = navigator.getGamepads?.()[0];
  if (!gp) return;
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  if (Math.hypot(ax, ay) > 0.15) { gpInput.x = ax; gpInput.f = -ay; }
  gpInput.sprint = !!gp.buttons[10]?.pressed;
  if (gameState === 'playing') {
    const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
    if (Math.hypot(rx, ry) > 0.2) {
      camYaw -= rx * dt * 2.6;
      camPitch = clamp(camPitch + ry * dt * 2.2, -0.18, 1.15);
    }
    const edge = (i, fn) => {
      const on = !!gp.buttons[i]?.pressed;
      if (on && !gpPrev[i]) fn();
      gpPrev[i] = on;
    };
    edge(0, () => press('roll'));
    edge(1, () => press('flask'));
    edge(2, () => press('light'));
    edge(3, () => press('heavy'));
    edge(4, () => toggleLock());
    edge(5, () => press('parry'));
    edge(9, () => { if (gameState === 'playing') pauseGame(); else if (gameState === 'paused') resumeGame(); });
  }
}

/* ================= screens / flow ================= */
function pauseGame() {
  if (gameState !== 'playing') return;
  gameState = 'paused';
  document.body.classList.remove('playing');
  clearKeys(); // resync input state — a stranded key must not survive a pause
  joy.x = 0; joy.y = 0; joyId = null; joyBase.style.display = 'none';
  suppressLockPause = true;
  document.exitPointerLock?.();
  $('pauseScreen').classList.remove('hidden');
}
function resumeGame() {
  if (gameState !== 'paused') return;
  clearKeys();
  $('pauseScreen').classList.add('hidden');
  gameState = 'playing';
  document.body.classList.add('playing');
}
function startGame() {
  if (gameState !== 'menu') return;
  SFX.init(); SFX.resume();
  const _ts = $('titleScreen');
  if (_ts) {
    _ts.classList.add('hidden');
    _ts.style.opacity = '0';
    _ts.style.pointerEvents = 'none';
    setTimeout(() => { _ts.style.visibility = 'hidden'; }, 850);
  }
  document.body.classList.add('playing');
  startedOnce = true;
  gameState = 'playing';
  // inherit current orbit camera for a smooth swoop-in
  const cp = camera.position, pp = entPos(player);
  const dx = cp.x - pp.x, dy = cp.y - (pp.y + 1.62), dz = cp.z - pp.z;
  const len = Math.hypot(dx, dy, dz) || 6;
  camYaw = Math.atan2(dx, dz);
  camPitch = clamp(Math.asin(dy / len), -0.1, 1.1);
  camDist = clamp(len, 4.5, 11);
  snapCam = false;
  showBanner('ASHENFALL', 'SLAY THE ASH-BOUND KNIGHT', 3200);
  setTimeout(() => ui.hint.classList.add('fade'), 10000);
  if (!touchMode) requestLockDesktop();
}
/* btnStart listener is registered near the top of this module so it works even if later init fails */
$('btnResume').addEventListener('click', () => { SFX.resume(); resumeGame(); requestLockDesktop(); });
$('pauseScreen').addEventListener('click', e => { if (e.target === $('pauseScreen')) { resumeGame(); requestLockDesktop(); } });
$('btnHomeward').addEventListener('click', () => {
  $('pauseScreen').classList.add('hidden');
  ui.fade.classList.add('on');
  setTimeout(() => {
    respawnPlayer();
    ui.fade.classList.remove('on');
  }, 550);
});
$('btnAbandon').addEventListener('click', () => {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  location.reload();
});
$('btnNG').addEventListener('click', () => {
  cycle++;
  bossDefeated = false;
  $('victoryScreen').classList.add('hidden');
  resetEnemy(boss);
  player.hp = player.maxHp;
  player.flask = player.maxFlask;
  refreshFlaskHUD();
  refreshObjective();
  saveGame();
  gameState = 'playing';
  document.body.classList.add('playing');
  showBanner(`JOURNEY ${cycle}`, 'THE KNIGHT RETURNS — STRONGER, HUNGRIER', 3200);
  SFX.resume();
  if (!touchMode) requestLockDesktop();
});
$('btnExplore').addEventListener('click', () => {
  $('victoryScreen').classList.add('hidden');
  gameState = 'playing';
  document.body.classList.add('playing');
  toast('ASHENFALL IS QUIET… FOR NOW', 2200);
  SFX.resume();
  if (!touchMode) requestLockDesktop();
});

/* quality & sound toggles */
let quality = 'high';
function applyQuality(q) {
  quality = q;
  document.querySelectorAll('.qLabel').forEach(el => el.textContent = q === 'high' ? 'High' : 'Low');
  const light = world.moonLight;
  if (q === 'high') {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touchMode ? 1.5 : 2));
    light.shadow.mapSize.set(touchMode ? 2048 : 4096, touchMode ? 2048 : 4096);
    useComposer = true;
  } else {
    renderer.setPixelRatio(1);
    light.shadow.mapSize.set(1024, 1024);
    useComposer = false;
  }
  ssaoPass.enabled = q === 'high';
  bloom.enabled = q === 'high';
  if (world.setFogDetail) world.setFogDetail(q !== 'high');
  if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
  composer.setPixelRatio(renderer.getPixelRatio());
  onResize();
}
document.querySelectorAll('.toggleQualityBtn').forEach(b => b.addEventListener('click', () => {
  applyQuality(quality === 'high' ? 'low' : 'high');
  SFX.lockS();
}));
function refreshSoundLabels() {
  document.querySelectorAll('.sLabel').forEach(el => el.textContent = SFX.enabled ? 'On' : 'Off');
}
document.querySelectorAll('.toggleSoundBtn').forEach(b => b.addEventListener('click', () => {
  SFX.init();
  SFX.setEnabled(!SFX.enabled);
  refreshSoundLabels();
}));

/* ================= resize ================= */
function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  ssaoPass.setSize(Math.max(2, Math.floor(innerWidth * (isCoarse ? 0.55 : 0.8))), Math.max(2, Math.floor(innerHeight * (isCoarse ? 0.55 : 0.8))));
}
addEventListener('resize', onResize);

/* ================= boot ================= */
loadSave();
if (bossDefeated) {
  boss.alive = false;
  boss.state = 'gone';
  boss.hp = 0;
  boss.rig.group.visible = false;
}
boss.maxHp = Math.round(boss.baseHp * bossHpScale());
boss.hp = boss.maxHp;
if (cycle > 1 || bossDefeated) $('titleJourney').textContent = `JOURNEY ${cycle}${bossDefeated ? ' — THE KNIGHT HAS FALLEN' : ''}`;
refreshFlaskHUD();
updateSoulsHUD();
refreshObjective();
refreshPromptText();
refreshSoundLabels();
applyQuality('high');
camera.position.set(Math.sin(menuAngle) * 17, 6.5, Math.cos(menuAngle) * 17 - 2);

/* ================= main loop ================= */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  let rawDt = Math.min(clock.getDelta(), 0.05);
  if (!Number.isFinite(rawDt) || rawDt <= 0) rawDt = 1 / 60; // never poison the clock
  rawTime += rawDt;
  if (hitstopT > 0) hitstopT -= rawDt;
  if (slowmoT > 0) slowmoT -= rawDt;
  const ts = hitstopT > 0 ? 0.06 : (slowmoT > 0 ? slowmoScale : 1);
  const dt = rawDt * ts;
  perfectDodgeCd -= rawDt;
  shake *= Math.exp(-rawDt * 5.5);
  camPunch *= Math.exp(-rawDt * 6.5);
  pollGamepad(rawDt);

  if (gameState === 'playing') {
    try {
      updatePlayer(dt);
      for (const ent of enemies) updateEnemy(ent, dt);
      updateTelegraphs();
      separationPass();
      updateLockMarker(dt);
      updatePrompt();
      updateCamera(dt);
      updateHUD();
    } catch (err) {
      // Never freeze mid-animation: surface the error and force a sane state.
      console.error('frame update failed:', err);
      const eb = $('errBox');
      if (eb) { eb.style.display = 'block'; eb.textContent = 'Recovered from a frame error (see console): ' + (err && err.message ? err.message : err); }
      player.state = 'idle'; player.stateT = 0;
      player.anim.attack = null; player.anim.rollT = -1; player.anim.drinkT = -1; player.anim.parryT = -1;
    }
  } else if (gameState === 'menu') {
    animateHumanoid(player, dt, rawTime);
    for (const ent of enemies) animateHumanoid(ent, dt, rawTime);
    updateCamera(dt);
  } else if (gameState === 'dead') {
    updatePlayer(dt);
    for (const ent of enemies) animateHumanoid(ent, rawDt, rawTime);
    updateCamera(rawDt);
    updateHUD();
  } else if (gameState === 'victory') {
    animateHumanoid(player, rawDt, rawTime);
    for (const ent of enemies) animateHumanoid(ent, rawDt, rawTime);
    updateCamera(rawDt);
  }

  const visDt = gameState === 'paused' ? 0 : (gameState === 'playing' ? dt : rawDt);
  if (visDt > 0) {
    world.updateFlames(visDt, rawTime);
    world.updateAsh(visDt, entPos(player), rawTime);
    updateBursts(visDt);
    updateShockwaves(visDt);
  }
  if (gameState !== 'paused') { updateBlobShadows(); updateTrails(rawDt); } // ribbon sampled in real time, even through hitstop/slow-mo
  gradePass.uniforms.uTime.value = rawTime;
  updateFloaters(rawDt);

  // fire crackle from the nearest brazier/bonfire flame
  if (gameState === 'playing') {
    crackleT -= rawDt;
    if (crackleT <= 0) {
      crackleT = rnd(0.08, 0.45);
      let best = null, bestD = 1e9;
      for (const f of world.flames) {
        const d = distXZ(entPos(player), f.group.position);
        if (d < bestD) { bestD = d; best = f; }
      }
      if (best && bestD < 18) SFX.pop(SFX.volAt(bestD, 1.15), { pan: panForWorldPos(best.group.position) });
    }
    // enemy footsteps — heavy boots carry across the stone
    for (const ent of enemies) {
      if (!ent.alive || ent.anim.speed < 1.4) continue;
      const idx = Math.floor((ent.walkPhase || 0) / Math.PI);
      if (idx !== ent._stepIdx) {
        ent._stepIdx = idx;
        const cue = audioCueFor(ent, ent.isBoss ? 1.5 : 0.75);
        if (cue.dist < 26) SFX.step(cue.vol * (ent.isBoss ? 1.5 : 1), { pan: cue.pan, dist: cue.dist, wet: 0.16 });
      }
    }
    // ambient world events: water drips, rats in the rubble, chains in the
    // wind, stone settling — the arena talks between fights
    ambT -= rawDt;
    if (ambT <= 0) {
      ambT = rnd(1.4, 4.2);
      const pp = entPos(player);
      const ang = rnd(0, Math.PI * 2), dist = rnd(5, 17);
      const pos = {
        x: clamp(pp.x + Math.sin(ang) * dist, -35, 35),
        z: clamp(pp.z + Math.cos(ang) * dist, -35, 35)
      };
      const pan = panForWorldPos(pos);
      const roll = Math.random();
      if (roll < 0.34) SFX.drip(pan, SFX.volAt(dist, 0.95));
      else if (roll < 0.58) SFX.rat(pan, SFX.volAt(dist, 0.85));
      else if (roll < 0.72) SFX.chain(pan, SFX.volAt(dist, 0.55));
      else SFX.stoneSettle(pan, SFX.volAt(dist, 0.85));
    }
  }
  // bloodstain pulse
  if (stainGroup.visible) {
    const s = 1 + Math.sin(rawTime * 3.2) * 0.13;
    stainGroup.scale.set(s, 1, s);
  }

  hurtFlashT = Math.max(0, hurtFlashT - rawDt * 2.1);
  ui.hurtFlash.style.opacity = (hurtFlashT * 0.85).toFixed(3);
  hitDirT = Math.max(0, hitDirT - rawDt * 1.6);
  if (ui.hitDir) {
    ui.hitDir.style.opacity = (hitDirT * 0.95).toFixed(3);
    if (hitDirT > 0) ui.hitDir.style.transform = `translate(-50%,-50%) rotate(${hitDirDeg.toFixed(1)}deg)`;
  }

  renderer.shadowMap.needsUpdate = true;
  try {
    if (useComposer) composer.render();
    else renderer.render(scene, camera);
  } catch (e) {
    console.error('Composer render failed, falling back to direct rendering:', e);
    useComposer = false;
    try { renderer.render(scene, camera); } catch (e2) { /* keep the loop alive */ }
  }
}
applyQuality('high');
loop();
