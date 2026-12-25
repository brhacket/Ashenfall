import * as THREE from 'three';
import { TEX } from './textures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = v => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOutCubic = t => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const easeOutQuart = t => { t = clamp01(t); return 1 - Math.pow(1 - t, 4); };
const easeOutBack = (t, s = 1.35) => { t = clamp01(t); const u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
const easeInOutCubic = t => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-Math.max(0, lambda) * Math.max(0, dt)));
const shortAngle = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const dampAngle = (cur, target, lambda, dt) => cur + shortAngle(cur, target) * (1 - Math.exp(-Math.max(0, lambda) * Math.max(0, dt)));
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

export const STRIKE_AT = { light: 0.5, heavy: 0.66, enemy: 0.57, sweep: 0.55, slam: 0.7 };

// Keyframed whole-body poses for each attack. The important change from a simple
// arm-only swing is the contrast between phases: coil/anticipation during the
// windup, a late-accelerating strike, and a recovery that overshoots slightly
// before settling. That three-beat rhythm is what makes a blocky rig feel like
// it has weight instead of snapping between poses.
export function attackPose(type, t, flip = 1) {
  t = clamp01(t);
  const base = {
    x: -0.35, z: -0.15, ty: 0, tx: 0.03, tz: 0,
    armLX: -0.58, armLZ: 0.3, elbowRX: -0.42, elbowLX: -0.32, wristX: -0.04,
    legRX: 0.08, legLX: -0.08, kneeRX: 0.14, kneeLX: 0.14,
    bodyDY: 0, headX: 0, headY: 0, scaleY: 1, scaleXZ: 1,
  };
  const settle = (value, target, r) => lerp(value, target, easeOutBack(r, 1.15));

  if (type === 'sweep') {
    const wEnd = 0.45, sEnd = STRIKE_AT.sweep;
    const w = easeOutQuart(t / wEnd);
    const sRaw = clamp01((t - wEnd) / (sEnd - wEnd));
    const s = Math.pow(sRaw, 1.65);
    const r = clamp01((t - sEnd) / (1 - sEnd));
    let x = lerp(lerp(base.x, -1.04, w), -1.22, s);
    let z = lerp(lerp(base.z, 1.38 * flip, w), -1.55 * flip, s);
    let ty = lerp(lerp(0, -0.52 * flip, w), 0.46 * flip, s);
    let tx = lerp(lerp(0.03, 0.1, w), 0.2, s);
    let armLX = lerp(lerp(base.armLX, -0.95, w), -0.18, s);
    let armLZ = lerp(lerp(base.armLZ, 0.72 * flip, w), 0.05 * flip, s);
    let elbowRX = lerp(lerp(base.elbowRX, -0.82, w), -0.05, s);
    let elbowLX = lerp(lerp(base.elbowLX, -0.7, w), -0.18, s);
    let wristX = lerp(lerp(base.wristX, 0.42, w), -0.28, s);
    let legRX = lerp(lerp(base.legRX, -0.48, w), 0.38, s);
    let legLX = lerp(lerp(base.legLX, 0.3, w), -0.42, s);
    let kneeRX = lerp(lerp(base.kneeRX, 0.42, w), 0.22, s);
    let kneeLX = lerp(lerp(base.kneeLX, 0.28, w), 0.5, s);
    let bodyDY = lerp(lerp(0, -0.08, w), -0.025, s);
    let scaleY = lerp(lerp(1, 0.92, w), 1.07, s);
    x = settle(x, base.x, r); z = settle(z, base.z, r); ty = settle(ty, 0, r); tx = settle(tx, base.tx, r);
    armLX = settle(armLX, base.armLX, r); armLZ = settle(armLZ, base.armLZ, r);
    elbowRX = settle(elbowRX, base.elbowRX, r); elbowLX = settle(elbowLX, base.elbowLX, r); wristX = settle(wristX, base.wristX, r);
    legRX = settle(legRX, base.legRX, r); legLX = settle(legLX, base.legLX, r);
    kneeRX = settle(kneeRX, base.kneeRX, r); kneeLX = settle(kneeLX, base.kneeLX, r);
    bodyDY = settle(bodyDY, 0, r); scaleY = settle(scaleY, 1, r);
    return {
      x, z, ty, tx, tz: ty * 0.18, armLX, armLZ, elbowRX, elbowLX, wristX,
      legRX, legLX, kneeRX, kneeLX, bodyDY,
      headX: -tx * 0.45 + 0.04 * s, headY: -ty * 0.48,
      scaleY, scaleXZ: 2 - scaleY,
    };
  }

  // Angles run past PI and toward 2*PI so the arm travels OVER the head
  // (up-back -> up -> forward -> down-forward) like a real overhead chop.
  // The strike ends exactly at STRIKE_AT so the visible blade contact and the
  // gameplay hit test happen on the same frame.
  const cfg = {
    light: { wEnd: 0.35, sEnd: STRIKE_AT.light, up: 2.38, down: 5.18, power: 0.82 },
    heavy: { wEnd: 0.55, sEnd: STRIKE_AT.heavy, up: 2.88, down: 5.46, power: 1.12 },
    enemy: { wEnd: 0.5, sEnd: STRIKE_AT.enemy, up: 2.52, down: 5.28, power: 0.95 },
    slam: { wEnd: 0.62, sEnd: STRIKE_AT.slam, up: 2.92, down: 5.52, power: 1.25 },
  }[type] || { wEnd: 0.35, sEnd: STRIKE_AT.light, up: 2.38, down: 5.18, power: 0.85 };
  const power = cfg.power;
  const w = easeOutQuart(t / cfg.wEnd);
  const sRaw = clamp01((t - cfg.wEnd) / (cfg.sEnd - cfg.wEnd));
  const s = Math.pow(sRaw, 1.72);
  const r = clamp01((t - cfg.sEnd) / (1 - cfg.sEnd));
  const endX = base.x + Math.PI * 2;

  let x = lerp(lerp(base.x, cfg.up, w), cfg.down, s);
  x = settle(x, endX, r);
  let z = lerp(lerp(base.z, -0.18 - 0.34 * flip, w), -0.04 + 0.16 * flip, s);
  z = settle(z, base.z, r);
  let ty = lerp(lerp(0, -0.54 * flip * power, w), 0.44 * flip * power, s);
  ty = settle(ty, 0, r);
  let tx = lerp(lerp(base.tx, -0.13 * power, w), 0.36 * power, s);
  tx = settle(tx, base.tx, r);
  let armLX = lerp(lerp(base.armLX, -1.08 * Math.max(0.65, power), w), -0.12, s);
  armLX = settle(armLX, base.armLX, r);
  let armLZ = lerp(lerp(base.armLZ, 0.68 * flip, w), 0.08 * flip, s);
  armLZ = settle(armLZ, base.armLZ, r);
  let elbowRX = lerp(lerp(base.elbowRX, -0.85, w), -0.04, s);
  elbowRX = settle(elbowRX, base.elbowRX, r);
  let elbowLX = lerp(lerp(base.elbowLX, -0.88, w), -0.16, s);
  elbowLX = settle(elbowLX, base.elbowLX, r);
  let wristX = lerp(lerp(base.wristX, 0.45 * power, w), -0.3 * power, s);
  wristX = settle(wristX, base.wristX, r);
  let legRX = lerp(lerp(base.legRX, 0.2, w), -0.46 * power, s);
  legRX = settle(legRX, base.legRX, r);
  let legLX = lerp(lerp(base.legLX, -0.3, w), 0.36 * power, s);
  legLX = settle(legLX, base.legLX, r);
  let kneeRX = lerp(lerp(base.kneeRX, 0.44 * power, w), 0.16, s);
  kneeRX = settle(kneeRX, base.kneeRX, r);
  let kneeLX = lerp(lerp(base.kneeLX, 0.3 * power, w), 0.52 * power, s);
  kneeLX = settle(kneeLX, base.kneeLX, r);
  let bodyDY = lerp(lerp(0, -0.09 * power, w), 0.015 * power, s);
  bodyDY = settle(bodyDY, 0, r);
  let scaleY = lerp(lerp(1, 0.905, w), 1 + 0.085 * power, s);
  scaleY = settle(scaleY, 1, r);

  return {
    x, z, ty, tx, tz: ty * 0.16,
    armLX, armLZ, elbowRX, elbowLX, wristX,
    legRX, legLX, kneeRX, kneeLX, bodyDY,
    headX: -tx * 0.52 - 0.03 * s, headY: -ty * 0.42,
    scaleY, scaleXZ: 2 - scaleY,
  };
}

function makeSword(len, width, mats) {
  const g = new THREE.Group();
  const bladeGeo = new THREE.BoxGeometry(width, len, 0.018);
  bladeGeo.translate(0, len / 2, 0);
  const blade = new THREE.Mesh(bladeGeo, mats.blade);
  g.add(blade);
  const tipGeo = new THREE.ConeGeometry(width * 0.72, len * 0.16, 4);
  tipGeo.translate(0, len + len * 0.08, 0);
  const tip = new THREE.Mesh(tipGeo, mats.blade);
  tip.rotation.y = Math.PI / 4;
  tip.scale.z = 0.22;
  g.add(tip);
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(width * 0.3, len * 0.8, 0.024), mats.bladeDark);
  fuller.position.y = len * 0.45;
  g.add(fuller);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(width * 2.7, 0.05, 0.06), mats.trim);
  g.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.17, 8), mats.leather);
  grip.position.y = -0.1;
  g.add(grip);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), mats.trim);
  pommel.position.y = -0.2; g.add(pommel);
  const tipObj = new THREE.Object3D();
  tipObj.position.set(0, len + 0.15, 0);
  g.add(tipObj);
  g.userData.tip = tipObj;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function makeHumanoid(opts = {}) {
  const {
    helmet = 'knight', armor = 0x8d99a8, cloth = 0x4a2226, trim = 0xc9a86a,
    skin = 0x9a8d7a, eye = 0xffc36b, shield = false, cape: hasCape = false,
    swordLen = 1.05, swordWidth = 0.075, scale = 1, hunch = 0,
  } = opts;

  const mats = {
    armor: new THREE.MeshStandardMaterial({ map: TEX.metal, color: armor, metalness: 0.85, roughness: 0.42, bumpMap: TEX.metal, bumpScale: 0.15 }),
    armorDark: new THREE.MeshStandardMaterial({ map: TEX.metal, color: new THREE.Color(armor).multiplyScalar(0.55), metalness: 0.8, roughness: 0.55 }),
    cloth: new THREE.MeshStandardMaterial({ map: TEX.cloth, color: cloth, roughness: 0.96, side: THREE.DoubleSide }),
    leather: new THREE.MeshStandardMaterial({ map: TEX.cloth, color: 0x5a4230, roughness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ map: TEX.cloth, color: skin, roughness: 0.85 }),
    blade: new THREE.MeshStandardMaterial({ map: TEX.metal, color: 0xbfc9d4, metalness: 0.95, roughness: 0.24 }),
    bladeDark: new THREE.MeshStandardMaterial({ color: 0x555e68, metalness: 0.9, roughness: 0.4 }),
    trim: new THREE.MeshStandardMaterial({ color: trim, metalness: 1, roughness: 0.32 }),
  };
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, emissive: new THREE.Color(eye), emissiveIntensity: 1.2, roughness: 0.4 });

  const group = new THREE.Group();
  const fallG = new THREE.Group();          // death fall pivot (local, after yaw)
  group.add(fallG);
  const rollG = new THREE.Group();          // roll pivot near body center
  rollG.position.y = 0.62;
  fallG.add(rollG);
  const bodyG = new THREE.Group();          // crouch / bob offsets
  bodyG.position.y = -0.62;
  rollG.add(bodyG);

  const add = (parent, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };

  // legs (pivot at hip, articulated at the knee with a visible ball joint)
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(0.14 * side, 0.98, 0);
    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8), mats.armor);
    hipBall.castShadow = true;
    hip.add(hipBall);
    const thighGeo = new THREE.CapsuleGeometry(0.108, 0.3, 4, 12);
    thighGeo.translate(0, -0.21, 0);
    const thigh = new THREE.Mesh(thighGeo, mats.armorDark);
    thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    hip.add(knee);
    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), mats.armor);
    kneeBall.castShadow = true;
    knee.add(kneeBall);
    const thighCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.126, 0.1, 12), mats.trim);
    thighCuff.position.y = -0.1; thighCuff.castShadow = true;
    knee.add(thighCuff);
    const shinGeo = new THREE.CapsuleGeometry(0.092, 0.28, 4, 12);
    shinGeo.translate(0, -0.2, 0);
    const shin = new THREE.Mesh(shinGeo, mats.armorDark);
    shin.castShadow = true;
    knee.add(shin);
    const boot = new THREE.Group();
    boot.position.set(0, -0.44, 0.01);
    knee.add(boot);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.32), mats.leather);
    foot.position.set(0, -0.035, 0.055); foot.castShadow = true;
    boot.add(foot);
    const toeCap = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.07, 0.09), mats.armor);
    toeCap.position.set(0, -0.045, 0.2); toeCap.castShadow = true;
    boot.add(toeCap);
    bodyG.add(hip);
    return { hip, knee, boot };
  }
  const legObjR = makeLeg(1), legObjL = makeLeg(-1);
  const legR = legObjR.hip, legL = legObjL.hip;

  // torso group (pivot at waist)
  const torsoG = new THREE.Group();
  torsoG.position.y = 0.98;
  bodyG.add(torsoG);

  const chest = add(torsoG, new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.32, 6, 14), mats.armor), 0, 0.34, 0);
  chest.scale.set(1, 1, 0.76);
  const breast = add(torsoG, new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.14), mats.armor), 0, 0.4, 0.13);
  breast.rotation.x = 0.08;
  const belt = add(torsoG, new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.315, 0.13, 14), mats.leather), 0, 0.07, 0);
  belt.scale.z = 0.8;
  const buckle = add(torsoG, new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.03), mats.trim), 0, 0.07, 0.24);
  // tassets (skirt plates)
  for (let i = -1; i <= 1; i++) {
    const t = add(torsoG, new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.3, 0.03), mats.armorDark), i * 0.17, -0.08, 0.17 - Math.abs(i) * 0.04);
    t.rotation.x = 0.18;
  }
  // pauldrons
  [1, -1].forEach(s => {
    const p = add(torsoG, new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), mats.armor), 0.35 * s, 0.58, 0);
    p.scale.set(1, 0.78, 1);
    if (helmet === 'boss') {
      const spike = add(p, new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), mats.trim), 0.08 * s, 0.16, 0);
      spike.rotation.z = -0.4 * s;
    }
  });
  const chestObj = new THREE.Object3D();
  chestObj.position.set(0, 0.38, 0.2);
  torsoG.add(chestObj);

  // head
  const headG = new THREE.Group();
  headG.position.set(0, 0.74, 0);
  torsoG.add(headG);
  const neck = add(headG, new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 8), mats.armorDark), 0, -0.06, 0);
  // eyes
  const eyeGeo = new THREE.SphereGeometry(0.026, 8, 6);
  [1, -1].forEach(s => {
    const e = new THREE.Mesh(eyeGeo, eyeMat);
    e.position.set(0.07 * s, 0.03, 0.175);
    headG.add(e);
  });

  if (helmet === 'knight') {
    const helm = add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), mats.armor), 0, 0.05, -0.01);
    helm.scale.set(1, 1.14, 1.04);
    const ridge = add(headG, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.34), mats.trim), 0, 0.26, -0.01);
    const visor = add(headG, new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.075, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0b0c0e, metalness: 0.6, roughness: 0.5 })), 0, 0.02, 0.185);
    const bevor = add(headG, new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.16, 12), mats.armorDark), 0, -0.13, 0.02);
    bevor.scale.z = 0.9;
  } else if (helmet === 'boss') {
    const helm = add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.235, 18, 14), mats.armor), 0, 0.06, -0.01);
    helm.scale.set(1, 1.18, 1.05);
    const face = add(headG, new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.05, 0.34, 12), mats.armorDark), 0, -0.14, 0.08);
    face.rotation.x = 0.18;
    const visor = add(headG, new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0.6, roughness: 0.5 })), 0, 0.02, 0.2);
    [1, -1].forEach(s => { // horns sweeping back
      const horn = add(headG, new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.52, 8), mats.trim), 0.2 * s, 0.24, -0.06);
      horn.rotation.set(-0.9, 0, -0.55 * s);
      const crown = add(headG, new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 6), mats.trim), 0.12 * s, 0.3, 0.05);
      crown.rotation.z = -0.35 * s;
    });
    const crest = add(headG, new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 6), mats.trim), 0, 0.32, 0.02);
  } else { // hollow — gaunt skull + ragged hood
    const skull = add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 10), mats.skin), 0, 0.04, 0);
    skull.scale.set(0.92, 1.08, 0.98);
    const jaw = add(headG, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.14), mats.skin), 0, -0.13, 0.05);
    const hood = add(headG, new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.55, 12, 1, true), mats.cloth), 0, 0.14, -0.05);
    hood.rotation.x = 0.32;
    const dark = add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x0d0b09, roughness: 1 })), 0, 0.02, 0.04);
    dark.scale.set(0.9, 1, 0.85);
  }

  // arms (shoulder -> elbow -> hand; the visible ball joint is central to the
  // articulated-figurine look and lets the forearm lag/extend independently)
  function makeArm(side, withSword) {
    const sh = new THREE.Group();
    sh.position.set(0.36 * side, 0.56, 0);
    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), mats.armorDark);
    shoulderBall.castShadow = true;
    sh.add(shoulderBall);
    const upperGeo = new THREE.CapsuleGeometry(0.092, 0.22, 4, 12);
    upperGeo.translate(0, -0.16, 0);
    const upper = new THREE.Mesh(upperGeo, mats.armor);
    upper.castShadow = true;
    sh.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    sh.add(elbow);
    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 8), mats.armorDark);
    elbowBall.castShadow = true;
    elbow.add(elbowBall);
    const foreGeo = new THREE.CapsuleGeometry(0.08, 0.18, 4, 12);
    foreGeo.translate(0, -0.13, 0);
    const fore = new THREE.Mesh(foreGeo, mats.armor);
    fore.castShadow = true;
    elbow.add(fore);
    const foreCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.102, 0.11, 12), mats.trim);
    foreCuff.position.y = -0.17; foreCuff.castShadow = true;
    elbow.add(foreCuff);
    const hand = new THREE.Group();
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);
    const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.17, 0.115), mats.leather);
    gauntlet.position.y = -0.03; gauntlet.castShadow = true;
    hand.add(gauntlet);
    torsoG.add(sh);
    let swordG = null;
    if (withSword) {
      swordG = makeSword(swordLen, swordWidth, mats);
      swordG.position.set(0, -0.08, 0.02);
      hand.add(swordG);
    }
    return { sh, elbow, hand, swordG };
  }
  const armR = makeArm(1, true);
  const armL = makeArm(-1, false);

  // shield on left forearm
  let shieldG = null;
  if (shield) {
    shieldG = new THREE.Group();
    shieldG.position.set(-0.06, -0.18, 0.13);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.74, 0.045), mats.armor);
    face.castShadow = true;
    shieldG.add(face);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.02), mats.trim);
    rim.position.z = -0.02; shieldG.add(rim);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.05, 12), mats.trim);
    boss.rotation.x = Math.PI / 2; boss.position.z = 0.04; shieldG.add(boss);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.02), mats.cloth);
    crossV.position.z = 0.035; shieldG.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.02), mats.cloth);
    crossH.position.z = 0.035; shieldG.add(crossH);
    [-1, 1].forEach(s => {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.74, 0.05), mats.armorDark);
      edge.position.set(0.28 * s, 0, -0.03); edge.rotation.y = -0.5 * s;
      shieldG.add(edge);
    });
    armL.elbow.add(shieldG);
  }

  // cape (vertex-animated)
  let cape = null;
  if (hasCape) {
    const geo = new THREE.PlaneGeometry(0.62, 1.05, 4, 7);
    geo.translate(0, -0.52, 0);
    const mesh = new THREE.Mesh(geo, mats.cloth);
    mesh.position.set(0, 0.62, -0.2);
    mesh.castShadow = true;
    torsoG.add(mesh);
    cape = { mesh, base: geo.attributes.position.array.slice() };
  }

  group.scale.setScalar(scale);

  const flashMats = [mats.armor, mats.armorDark, mats.cloth, mats.leather, mats.blade, mats.bladeDark, mats.trim, mats.skin];
  flashMats.forEach(m => { m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEI = m.emissiveIntensity; });
  const allMats = [...flashMats, eyeMat];

  return {
    group, fallG, rollG, bodyG, torsoG, headG,
    armR: armR.sh, armL: armL.sh, elbowR: armR.elbow, elbowL: armL.elbow,
    handR: armR.hand, handL: armL.hand,
    swordG: armR.swordG, swordTip: armR.swordG?.userData.tip,
    legR, legL, kneeR: legObjR.knee, kneeL: legObjL.knee,
    bootR: legObjR.boot, bootL: legObjL.boot,
    shieldG, cape, chestObj, eyeMat, mats,
    flashMats, allMats,
    setFade(o) {
      allMats.forEach(m => { m.transparent = o < 1; m.opacity = o; });
      eyeMat.transparent = o < 1; eyeMat.opacity = o;
    },
  };
}

export function resetRigVisual(rig) {
  rig.fallG.rotation.set(0, 0, 0);
  rig.rollG.rotation.set(0, 0, 0);
  rig.rollG.position.set(0, 0.62, 0);
  rig.bodyG.position.set(0, -0.62, 0);
  rig.bodyG.rotation.set(0, 0, 0);
  rig.torsoG.rotation.set(0, 0, 0);
  rig.torsoG.scale.set(1, 1, 1);
  rig.headG.rotation.set(0, 0, 0);
  rig.armR.rotation.set(0, 0, 0); rig.armL.rotation.set(0, 0, 0);
  if (rig.elbowR) rig.elbowR.rotation.set(0, 0, 0);
  if (rig.elbowL) rig.elbowL.rotation.set(0, 0, 0);
  rig.legR.rotation.x = 0; rig.legL.rotation.x = 0;
  if (rig.kneeR) rig.kneeR.rotation.x = 0;
  if (rig.kneeL) rig.kneeL.rotation.x = 0;
  if (rig.bootR) rig.bootR.rotation.x = 0;
  if (rig.bootL) rig.bootL.rotation.x = 0;
  if (rig.swordG) rig.swordG.rotation.x = Math.PI;
  rig.pose = null; // force the damped pose layer to re-seed from the clean rig
  rig.setFade(1);
  rig.group.visible = true;
}

// Central procedural pose driver. ent.anim fields:
// speed, attack {t,dur,type,flip}|null, rollT (-1 off, else 0..1), parryT, drinkT,
// hurt (0..1), flash (0..1), stagger (bool), dormant (0..1), deathT (null or seconds), tele (bool), headYaw,
// exhaust/worry/restSit (0..1 feelings layers), victoryT/celebrateT (-1 off else 0..1), headPitch
//
// The driver works in two layers:
// 1) compute a target pose from locomotion / attack / reaction state;
// 2) damp every joint toward that target. Layer 2 is what removes the old
//    robotic pops when one action interrupts another mid-swing.
export function animateHumanoid(ent, dt, time) {
  const rig = ent.rig, A = ent.anim;
  const seed = ent.phaseSeed || 0;
  const speed = clamp(A.speed || 0, 0, 10);
  const speedNorm = clamp(speed / 5, 0, 1);
  const gaitTarget = (A.speed > 0.35 && A.rollT < 0 && A.deathT == null) ? clamp(speed / 4.4, 0.22, 1) : 0;
  ent.moveBlend = damp(ent.moveBlend || 0, gaitTarget, 7, dt);
  const mb = ent.moveBlend;
  ent.walkPhase = (ent.walkPhase || 0) + dt * (2.9 + speed * 1.72) * (0.25 + 0.75 * mb);
  const phase = ent.walkPhase;
  const sw = Math.sin(phase);
  const feelEx = clamp01(A.exhaust || 0), feelWo = clamp01(A.worry || 0);
  // breathing is emotion: exhaustion slows and deepens it, worry makes it
  // fast and shallow — the whole body (cape included) inherits the rhythm.
  const breath = Math.sin(time * (1.65 - feelEx * 0.72 + feelWo * 1.35) + seed) * (1 + feelEx * 0.85 - feelWo * 0.22);
  const weight = Math.sin(time * 0.42 + seed * 1.7);
  const hitSide = Math.sin(seed * 12.9898) >= 0 ? 1 : -1;

  // Cape inertia: turning and forward speed make the cloth trail with a lag
  // instead of snapping rigidly to the torso every frame.
  const facingNow = ent.facing ?? rig.group.rotation.y;
  const prevFacing = ent._prevFacing ?? facingNow;
  const turnRate = dt > 0.0001 ? clamp(shortAngle(prevFacing, facingNow) / dt, -6, 6) : 0;
  ent._prevFacing = facingNow;
  ent.capeTrail = damp(ent.capeTrail || 0, clamp(speedNorm * 0.55 + mb * 0.14, 0, 0.8), 5, dt);
  ent.capeSway = damp(ent.capeSway || 0, clamp(-turnRate * 0.1, -0.6, 0.6), 6, dt);

  const updateCape = (extraLift = 0, extraSway = 0) => {
    if (!rig.cape) return;
    const pos = rig.cape.mesh.geometry.attributes.position;
    const base = rig.cape.base;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const row = clamp(-by / 1.05, 0, 1);
      const row2 = row * row;
      const fold = Math.sin(time * 3.1 - row * 5.2 + phase * 0.55 + seed) * 0.05 * row2 * (0.55 + mb + speedNorm * 0.7);
      const swayX = ent.capeSway * row2 * 0.55 + extraSway * row2 +
        Math.sin(time * 2.1 + row * 3.4 + seed) * 0.018 * row * (1 + speedNorm * 1.5);
      const trailZ = row * (0.07 + ent.capeTrail * 0.5) + row2 * (0.05 + Math.max(0, extraLift));
      pos.setXYZ(i,
        bx + swayX,
        by + Math.sin(time * 2.35 - row * 3 + seed) * 0.012 * row + Math.max(0, extraLift) * row * 0.1,
        bz - trailZ + fold + Math.sin(bx * 11 - row * 4 + time * 2.7 + seed) * 0.018 * row - row * 0.02 * breath);
    }
    pos.needsUpdate = true;
    rig.cape.mesh.geometry.computeVertexNormals();
  };

  // ---- death: buckle, pitch, settle; limbs flop rather than holding pose ----
  if (A.deathT != null) {
    const p = clamp01(A.deathT / 0.9);
    const fall = easeOutCubic(p);
    const settleBounce = p > 0.55 && p < 1 ? Math.sin(clamp01((p - 0.55) / 0.45) * Math.PI) * 0.045 * (1 - p) : 0;
    rig.fallG.rotation.x = -fall * 1.47 + settleBounce;
    rig.fallG.rotation.z = damp(rig.fallG.rotation.z, fall * 0.1, 7, dt);
    rig.rollG.rotation.x = dampAngle(wrapAngle(rig.rollG.rotation.x), 0, 16, dt);
    rig.rollG.rotation.z = damp(rig.rollG.rotation.z, fall * 0.14, 7, dt);
    rig.rollG.position.y = damp(rig.rollG.position.y, 0.62 - fall * 0.035, 10, dt);
    rig.bodyG.position.set(0, -0.62 - fall * 0.025, 0);
    rig.torsoG.rotation.set(
      damp(rig.torsoG.rotation.x, -0.1, 5, dt),
      damp(rig.torsoG.rotation.y, 0.06, 5, dt),
      damp(rig.torsoG.rotation.z, 0.12, 5, dt));
    rig.torsoG.scale.set(damp(rig.torsoG.scale.x, 1.03, 6, dt), damp(rig.torsoG.scale.y, 0.97, 6, dt), damp(rig.torsoG.scale.z, 1.03, 6, dt));
    rig.headG.rotation.set(damp(rig.headG.rotation.x, 0.42, 5, dt), damp(rig.headG.rotation.y, 0.12, 5, dt), damp(rig.headG.rotation.z, 0.2 * fall, 5, dt));
    rig.armR.rotation.set(dampAngle(rig.armR.rotation.x, -0.1, 5, dt), 0, damp(rig.armR.rotation.z, 0.68, 5, dt));
    rig.armL.rotation.set(dampAngle(rig.armL.rotation.x, -0.32, 5, dt), 0, damp(rig.armL.rotation.z, -0.55, 5, dt));
    if (rig.elbowR) rig.elbowR.rotation.x = damp(rig.elbowR.rotation.x, -0.22, 5, dt);
    if (rig.elbowL) rig.elbowL.rotation.x = damp(rig.elbowL.rotation.x, -0.3, 5, dt);
    rig.legR.rotation.x = damp(rig.legR.rotation.x, 0.24, 5, dt);
    rig.legL.rotation.x = damp(rig.legL.rotation.x, -0.14, 5, dt);
    if (rig.kneeR) rig.kneeR.rotation.x = damp(rig.kneeR.rotation.x, 0.42 * fall + 0.08, 5, dt);
    if (rig.kneeL) rig.kneeL.rotation.x = damp(rig.kneeL.rotation.x, 0.2 * fall + 0.08, 5, dt);
    if (rig.swordG) rig.swordG.rotation.x = damp(rig.swordG.rotation.x, Math.PI + 0.55, 5, dt);
    rig.eyeMat.emissiveIntensity = 0.15;
    updateCape(0.03 * fall, fall * 0.1);
    return;
  }
  rig.fallG.rotation.x = damp(rig.fallG.rotation.x, 0, 18, dt);
  rig.fallG.rotation.z = damp(rig.fallG.rotation.z, 0, 18, dt);

  // ---- locomotion / idle target pose ----
  let armRX = -0.38 - speedNorm * 0.1 + sw * 0.18 * mb;
  let armRZ = -0.14 - mb * 0.03;
  let elbowRX = -0.5 - speedNorm * 0.1 - sw * 0.05 * mb;
  let armLX = rig.shieldG ? -0.67 : -0.53 - sw * 0.18 * mb - speedNorm * 0.05;
  let armLZ = rig.shieldG ? 0.47 : 0.3 + sw * 0.03 * mb;
  let elbowLX = rig.shieldG ? -0.95 : -0.34 - sw * 0.05 * mb;
  let torsoX = (ent.hunch || 0) + speedNorm * 0.13 + breath * 0.012;
  let torsoY = -sw * 0.075 * mb + weight * 0.012 * (1 - mb);
  let torsoZ = sw * 0.03 * mb + weight * 0.014 * (1 - mb);
  let headX = -(ent.hunch || 0) * 0.62 - torsoX * 0.3 + breath * 0.01;
  let headY = (A.headYaw || 0) - torsoY * 0.55;
  let legRX = -sw * 0.62 * mb + speedNorm * 0.04;
  let legLX = sw * 0.62 * mb - speedNorm * 0.02;
  const kneeSwing = ph => Math.pow(Math.max(0, Math.cos(ph + 0.45)), 1.7);
  let kneeRX = 0.09 + mb * (0.08 + 0.62 * kneeSwing(phase));
  let kneeLX = 0.09 + mb * (0.08 + 0.62 * kneeSwing(phase + Math.PI));
  let bodyY = -0.62 + Math.abs(Math.sin(phase)) * 0.05 * mb + breath * 0.007 - speedNorm * 0.015;
  let bodyZ = sw * 0.025 * mb + weight * 0.012 * (1 - mb);
  let wristX = -0.05 + Math.sin(time * 1.9 + seed) * 0.03 - sw * 0.05 * mb;
  let scaleY = 1 + breath * 0.006 - speedNorm * 0.008;
  let scaleXZ = 1 - breath * 0.003 + speedNorm * 0.004;
  let capeLift = 0;
  let capeExtraSway = 0;

  // ---- attack: whole-body keyframes replace arm/torso/legs/off-hand ----
  if (A.attack) {
    const p = attackPose(A.attack.type, clamp01(A.attack.t / A.attack.dur), A.attack.flip || 1);
    armRX = p.x; armRZ = p.z; torsoY = p.ty; torsoX += p.tx; torsoZ = p.tz || 0;
    armLX = p.armLX; armLZ = p.armLZ; elbowRX = p.elbowRX; elbowLX = p.elbowLX; wristX = p.wristX;
    legRX = lerp(legRX, p.legRX, 0.84); legLX = lerp(legLX, p.legLX, 0.84);
    kneeRX = lerp(kneeRX, p.kneeRX, 0.84); kneeLX = lerp(kneeLX, p.kneeLX, 0.84);
    bodyY += p.bodyDY; bodyZ += p.ty * 0.025;
    headX = lerp(headX, p.headX, 0.82);
    headY = lerp(headY, (A.headYaw || 0) + p.headY, 0.82);
    scaleY *= p.scaleY; scaleXZ *= p.scaleXZ;
    capeExtraSway = -p.ty * 0.2;
    if (rig.shieldG) { // the shield stays a guard; it does not windmill with attacks
      armLX = lerp(armLX, -0.72, 0.42); armLZ = lerp(armLZ, 0.48, 0.42); elbowLX = lerp(elbowLX, -0.98, 0.45);
    }
  }

  // ---- parry ----
  if (A.parryT != null && A.parryT >= 0) {
    const t = A.parryT;
    const raise = ss(0, 0.16, t) * (1 - ss(0.52, 1, t));
    armRX = lerp(armRX, -1.22, raise); armRZ = lerp(armRZ, 1.08, raise);
    elbowRX = lerp(elbowRX, -0.58, raise);
    armLX = lerp(armLX, 0.18, raise); elbowLX = lerp(elbowLX, -0.15, raise);
    torsoY = lerp(torsoY, -0.4, raise); torsoX += -0.03 * raise;
    headY = lerp(headY, -0.08, raise);
    legRX = lerp(legRX, 0.24, raise); legLX = lerp(legLX, -0.24, raise);
    kneeRX = lerp(kneeRX, 0.32, raise); kneeLX = lerp(kneeLX, 0.3, raise);
    bodyY -= 0.04 * raise; wristX = lerp(wristX, 0.34, raise);
  }

  // ---- drink ----
  if (A.drinkT != null && A.drinkT >= 0) {
    const t = A.drinkT;
    const raise = ss(0.05, 0.3, t) * (1 - ss(0.8, 1, t));
    armLX = lerp(armLX, -2.02, raise); armLZ = lerp(armLZ, 0.1, raise);
    elbowLX = lerp(elbowLX, -1.18, raise);
    armRX = lerp(armRX, 0.12, raise); elbowRX = lerp(elbowRX, -0.14, raise);
    headX = lerp(headX, -0.36, raise); headY = lerp(headY, 0.05, raise);
    torsoX += 0.07 * raise; torsoZ += 0.05 * raise;
    kneeRX = lerp(kneeRX, 0.2, raise); kneeLX = lerp(kneeLX, 0.18, raise);
    bodyY -= 0.025 * raise;
  }

  // ---- hurt flinch (direction varies a little per character) ----
  if (A.hurt > 0) {
    const h = clamp01(A.hurt);
    const hit = h * h * (3 - 2 * h);
    torsoX -= hit * 0.38; torsoZ += hit * hitSide * 0.13;
    headX -= hit * 0.42; headY += hit * hitSide * 0.12;
    armRX += hit * 0.42; armLX += hit * 0.3;
    armRZ -= hit * hitSide * 0.16; armLZ += hit * hitSide * 0.18;
    elbowRX -= hit * 0.28; elbowLX -= hit * 0.2;
    kneeRX += hit * 0.14; kneeLX += hit * 0.1;
    bodyY -= hit * 0.06; scaleY *= 1 - hit * 0.075; scaleXZ *= 1 + hit * 0.045;
    capeExtraSway += hit * hitSide * 0.12;
  }

  // ---- impact lurch: whole-body shove along the local facing axis ----
  // Positive = knocked backward (the usual case when struck from the front).
  if (A.lurch) {
    const l = clamp(A.lurch, -0.6, 0.6);
    bodyZ -= l * 0.22;
    torsoX -= l * 0.34;
    headX -= l * 0.2;
    armRX += l * 0.25;
    scaleY *= 1 - Math.abs(l) * 0.05;
    capeExtraSway += l * 0.1;
    A.lurch *= Math.exp(-6.5 * dt);
    if (Math.abs(A.lurch) < 0.002) A.lurch = 0;
  }

  // ---- stagger: knees buckle, guard collapses, weight sways unevenly ----
  if (A.stagger) {
    const sway = Math.sin(time * 2.1 + seed);
    const sway2 = Math.sin(time * 3.3 + seed * 2.1);
    bodyY = -0.84; bodyZ = sway * 0.035;
    torsoX = 0.42 + sway * 0.045; torsoY = sway2 * 0.07; torsoZ = sway * 0.085;
    headX = 0.5 + sway2 * 0.05; headY = sway * 0.13;
    armRX = -0.08 + sway * 0.08; armRZ = 0.18; elbowRX = -0.12;
    armLX = -0.2; armLZ = 0.08; elbowLX = -0.2;
    legRX = 0.32; legLX = -0.42; kneeRX = 0.58; kneeLX = 0.4;
    wristX = 0.28; scaleY = 0.965; scaleXZ = 1.018;
    capeExtraSway = sway * 0.12;
  }

  // ---- dormant (boss statue-like idle, sword lowered to the stone) ----
  const dorm = clamp01(A.dormant || 0);
  if (dorm > 0) {
    bodyY -= 0.17 * dorm; torsoX += 0.18 * dorm; torsoZ += 0.03 * dorm;
    headX += 0.55 * dorm; headY = lerp(headY, 0, dorm);
    armRX = lerp(armRX, 0.12, dorm); armRZ = lerp(armRZ, -0.04, dorm); elbowRX = lerp(elbowRX, -0.08, dorm);
    armLX = lerp(armLX, 0.04, dorm); armLZ = lerp(armLZ, 0.08, dorm); elbowLX = lerp(elbowLX, -0.12, dorm);
    legRX = lerp(legRX, 0.14, dorm); legLX = lerp(legLX, -0.08, dorm);
    kneeRX = lerp(kneeRX, 0.38, dorm); kneeLX = lerp(kneeLX, 0.24, dorm);
    wristX = lerp(wristX, 0.3, dorm); scaleY *= 1 - 0.015 * dorm;
  }

  // ---- roll: limbs tuck, the pivot eases, and exit uses the nearest angle ----
  const rolling = A.rollT != null && A.rollT >= 0;
  if (rolling) {
    const t = clamp01(A.rollT);
    const tuck = Math.sin(t * Math.PI);
    rig.rollG.rotation.x = easeInOutCubic(t) * Math.PI * 2;
    rig.rollG.rotation.y = 0;
    rig.rollG.rotation.z = 0.05 * Math.sin(t * Math.PI * 2);
    rig.rollG.position.y = 0.62 + Math.sin(t * Math.PI) * 0.24;
    legRX = -0.82 - 0.25 * tuck; legLX = -0.62 - 0.18 * tuck;
    kneeRX = 1.18 + 0.45 * tuck; kneeLX = 1.02 + 0.35 * tuck;
    armRX = -0.9 - 0.25 * tuck; armLX = -0.75 - 0.2 * tuck;
    elbowRX = -1.28 - 0.35 * tuck; elbowLX = -1.08 - 0.3 * tuck;
    torsoX = 0.32 + 0.22 * tuck; torsoZ = 0.08 * tuck; headX = 0.3 + 0.2 * tuck;
    bodyY -= 0.07 * tuck; wristX = 0.45 * tuck; scaleY *= 1 - 0.085 * tuck; scaleXZ *= 1 + 0.05 * tuck;
    capeLift = 0.45 * tuck;
  } else {
    // CRITICAL: wrap before damping. Damping from 2PI toward 0 the long way
    // makes the character spin backwards out of an otherwise finished roll.
    rig.rollG.rotation.x = dampAngle(wrapAngle(rig.rollG.rotation.x), 0, 20, dt);
    rig.rollG.rotation.y = 0;
    rig.rollG.rotation.z = damp(rig.rollG.rotation.z, 0, 16, dt);
    rig.rollG.position.y = damp(rig.rollG.position.y, 0.62, 20, dt);
  }


  // ---- feelings layer (additive: posture + breathing carry the emotion) ----
  // Exhaustion collapses the body and hangs the arms; worry tightens the
  // guard; resting sits the little figure down by the fire. Victory and
  // celebration are short whole-body punctuation. All of it yields to
  // attacks and rolls, which own the limbs while they run.
  if (!rolling && !A.attack) {
    const ex = feelEx, wo = feelWo;
    if (ex > 0.001) {
      torsoX += 0.34 * ex; headX += 0.4 * ex;
      armRX = lerp(armRX, 0.2, ex * 0.8); armRZ = lerp(armRZ, -0.03, ex * 0.7);
      elbowRX = lerp(elbowRX, -0.1, ex * 0.8);
      armLX = lerp(armLX, -0.12, ex * 0.75); armLZ = lerp(armLZ, 0.1, ex * 0.7);
      elbowLX = lerp(elbowLX, -0.18, ex * 0.75);
      kneeRX += 0.13 * ex; kneeLX += 0.11 * ex;
      bodyY -= 0.075 * ex; scaleY *= 1 - 0.028 * ex; scaleXZ *= 1 + 0.018 * ex;
    }
    if (wo > 0.001) {
      torsoX += 0.07 * wo; bodyY -= 0.035 * wo;
      kneeRX += 0.06 * wo; kneeLX += 0.06 * wo;
      if (rig.shieldG) { armLX = lerp(armLX, -0.82, wo * 0.6); armLZ = lerp(armLZ, 0.56, wo * 0.6); elbowLX = lerp(elbowLX, -1.05, wo * 0.6); }
      headY += Math.sin(time * 0.9 + seed) * 0.16 * wo;
    }
    const rs = clamp01(A.restSit || 0);
    if (rs > 0.001) {
      bodyY = lerp(bodyY, -0.62 - 0.3 * rs, rs);
      legRX = lerp(legRX, -1.28, rs); legLX = lerp(legLX, -1.22, rs);
      kneeRX = lerp(kneeRX, 1.18, rs); kneeLX = lerp(kneeLX, 1.08, rs);
      armRX = lerp(armRX, 0.16, rs); armRZ = lerp(armRZ, -0.06, rs); elbowRX = lerp(elbowRX, -0.3, rs);
      armLX = lerp(armLX, -0.52, rs); armLZ = lerp(armLZ, 0.22, rs); elbowLX = lerp(elbowLX, -0.72, rs);
      torsoX = lerp(torsoX, 0.14, rs); headX = lerp(headX, 0.22, rs);
      wristX = lerp(wristX, 0.25, rs);
      scaleY *= 1 - 0.02 * rs;
    }
    if (A.victoryT != null && A.victoryT >= 0) {
      const t = clamp01(A.victoryT);
      const v = ss(0, 0.16, t) * (1 - ss(0.68, 1, t)); // relief: sword lowers, head lifts
      armRX = lerp(armRX, 0.08, v); armRZ = lerp(armRZ, -0.05, v); elbowRX = lerp(elbowRX, -0.16, v);
      headX = lerp(headX, -0.13, v); torsoX += -0.045 * v;
      bodyY += 0.012 * v; wristX = lerp(wristX, 0.3, v);
    }
    if (A.celebrateT != null && A.celebrateT >= 0) {
      const t = clamp01(A.celebrateT);
      const c = ss(0, 0.18, t) * (1 - ss(0.62, 1, t)); // triumph: sword raised to the sky
      armRX = lerp(armRX, -2.55, c); armRZ = lerp(armRZ, 0.18, c); elbowRX = lerp(elbowRX, -0.25, c);
      headX = lerp(headX, -0.18, c); torsoX += -0.05 * c;
      bodyY += Math.abs(Math.sin(t * Math.PI * 2)) * 0.035 * c;
    }
    headX += A.headPitch || 0;
  }

  // ---- elastic squash spring (volume-preserving; X compensates Y) ----
  // Impulses on hurt onset and roll-exit landing; the underdamped oscillator
  // gives squash -> overshoot stretch -> settle, the classic weight cue.
  {
    const prevHurt = ent._sqPrevHurt || 0;
    if (A.hurt > 0.9 && prevHurt <= 0.9) ent._sqV = (ent._sqV || 0) - 1.3;
    ent._sqPrevHurt = A.hurt || 0;
    if (ent._wasRolling && !rolling) ent._sqV = (ent._sqV || 0) - 0.85; // landing absorption
    ent._wasRolling = rolling;
    const sqAcc = -95 * (ent._sq || 0) - 7 * (ent._sqV || 0);
    ent._sqV = (ent._sqV || 0) + sqAcc * dt;
    ent._sq = clamp((ent._sq || 0) + ent._sqV * dt, -0.16, 0.16);
    scaleY *= 1 + ent._sq;
    scaleXZ *= 1 - ent._sq * 0.55;
  }

  // ---- damped joint layer (the smoothness layer) ----
  if (!rig.pose) {
    rig.pose = {
      armRX: rig.armR.rotation.x, armRZ: rig.armR.rotation.z,
      armLX: rig.armL.rotation.x, armLZ: rig.armL.rotation.z,
      elbowRX: rig.elbowR?.rotation.x || 0, elbowLX: rig.elbowL?.rotation.x || 0,
      torsoX: rig.torsoG.rotation.x, torsoY: rig.torsoG.rotation.y, torsoZ: rig.torsoG.rotation.z,
      headX: rig.headG.rotation.x, headY: rig.headG.rotation.y,
      legRX: rig.legR.rotation.x, legLX: rig.legL.rotation.x,
      kneeRX: rig.kneeR?.rotation.x || 0, kneeLX: rig.kneeL?.rotation.x || 0,
      bodyY: rig.bodyG.position.y || -0.62, bodyZ: rig.bodyG.position.z || 0,
      wristX: 0, scaleY: rig.torsoG.scale.y || 1, scaleXZ: rig.torsoG.scale.x || 1,
    };
  }
  const P = rig.pose;
  P.armRX = dampAngle(P.armRX, armRX, rolling ? 30 : 24, dt); P.armRZ = dampAngle(P.armRZ, armRZ, 26, dt);
  P.armLX = dampAngle(P.armLX, armLX, rolling ? 30 : 24, dt); P.armLZ = dampAngle(P.armLZ, armLZ, 26, dt);
  P.elbowRX = damp(P.elbowRX, elbowRX, 30, dt); P.elbowLX = damp(P.elbowLX, elbowLX, 30, dt);
  P.torsoX = damp(P.torsoX, torsoX, 18, dt); P.torsoY = dampAngle(P.torsoY, torsoY, 18, dt); P.torsoZ = damp(P.torsoZ, torsoZ, 16, dt);
  P.headX = damp(P.headX, headX, 21, dt); P.headY = dampAngle(P.headY, headY, 21, dt);
  P.legRX = damp(P.legRX, legRX, 28, dt); P.legLX = damp(P.legLX, legLX, 28, dt);
  P.kneeRX = damp(P.kneeRX, kneeRX, 30, dt); P.kneeLX = damp(P.kneeLX, kneeLX, 30, dt);
  P.bodyY = damp(P.bodyY, bodyY, 20, dt); P.bodyZ = damp(P.bodyZ, bodyZ, 18, dt);
  P.wristX = damp(P.wristX, wristX, 32, dt);
  P.scaleY = damp(P.scaleY, scaleY, 18, dt); P.scaleXZ = damp(P.scaleXZ, scaleXZ, 18, dt);

  // ---- apply smoothed pose ----
  rig.bodyG.position.set(0, P.bodyY, P.bodyZ);
  rig.torsoG.rotation.set(P.torsoX, P.torsoY, P.torsoZ);
  rig.torsoG.position.y = 0.98;
  rig.torsoG.scale.set(P.scaleXZ, P.scaleY, P.scaleXZ);
  rig.headG.rotation.set(P.headX, P.headY, -P.torsoZ * 0.3);
  rig.armR.rotation.set(P.armRX, 0, P.armRZ);
  rig.armL.rotation.set(P.armLX, 0, P.armLZ);
  if (rig.elbowR) rig.elbowR.rotation.set(P.elbowRX, 0, 0);
  if (rig.elbowL) rig.elbowL.rotation.set(P.elbowLX, 0, 0);
  rig.legR.rotation.x = P.legRX;
  rig.legL.rotation.x = P.legLX;
  if (rig.kneeR) rig.kneeR.rotation.x = P.kneeRX;
  if (rig.kneeL) rig.kneeL.rotation.x = P.kneeLX;
  if (rig.bootR) rig.bootR.rotation.x = clamp(-(P.legRX + P.kneeRX) * 0.38, -0.34, 0.34);
  if (rig.bootL) rig.bootL.rotation.x = clamp(-(P.legLX + P.kneeLX) * 0.38, -0.34, 0.34);
  if (rig.swordG) rig.swordG.rotation.x = Math.PI + P.wristX; // blade continues the forearm, with wrist lag

  // ---- hit flash ----
  if (A.flash > 0) {
    const f = clamp01(A.flash);
    rig.flashMats.forEach(m => { m.emissive.setRGB(0.85 * f, 0.13 * f, 0.08 * f); m.emissiveIntensity = 1; });
  } else {
    rig.flashMats.forEach(m => {
      if (m.userData.baseEmissive) { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; }
    });
  }

  // ---- eyes ----
  let eyeI = 1.05;
  if (A.tele) eyeI = 3.4 + Math.sin(time * 34) * 0.9;
  if (ent.isBoss && ent.phase2) eyeI += 1.6;
  rig.eyeMat.emissiveIntensity = eyeI;

  updateCape(capeLift, capeExtraSway - P.torsoY * 0.16);
}
