import * as THREE from 'three';
import { TEX } from './textures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const STRIKE_AT = { light: 0.5, heavy: 0.66, enemy: 0.57, sweep: 0.55, slam: 0.7 };

// Keyframed sword-arm + torso poses for each attack type. t is 0..1 across the swing.
export function attackPose(type, t, flip = 1) {
  let x, z = -0.15, ty = 0, tx = 0;
  if (type === 'sweep') {
    const w = ss(0, 0.45, t), s = ss(0.45, 0.62, t), r = ss(0.62, 1, t);
    z = lerp(lerp(-0.1, 1.35 * flip, w), -1.5 * flip, s);
    x = lerp(lerp(-0.3, -1.05, w), -1.2, s);
    let txv = lerp(lerp(0, -0.42 * flip, w), 0.38 * flip, s);
    ty = txv * (1 - r * 0.7);
    x = lerp(x + (type === 'sweep' ? 0 : 0), -0.3, r);
    z = lerp(z, -0.15, r);
    return { x, z, ty, tx: 0.12 };
  }
  // Angles run past PI and toward 2*PI so the arm travels OVER the head
  // (up-back -> up -> forward -> down-forward) like a real overhead chop.
  const cfg = {
    light: { wEnd: 0.35, sEnd: 0.58, up: 2.4, down: 5.3 },
    heavy: { wEnd: 0.55, sEnd: 0.72, up: 2.9, down: 5.5 },
    enemy: { wEnd: 0.5, sEnd: 0.63, up: 2.5, down: 5.25 },
    slam: { wEnd: 0.62, sEnd: 0.74, up: 2.9, down: 5.55 },
  }[type] || { wEnd: 0.35, sEnd: 0.58, up: 2.4, down: 5.3 };
  const w = ss(0, cfg.wEnd, t), s = ss(cfg.wEnd, cfg.sEnd, t), r = ss(cfg.sEnd, 1, t);
  x = lerp(lerp(-0.35, cfg.up, w), cfg.down, s);
  x = lerp(x, -0.35 + Math.PI * 2, r); // recover continuing forward (same angle as idle, mod 2PI)
  tx = (type === 'heavy' || type === 'slam') ? 0.3 * w * (1 - s) + 0.36 * s * (1 - r * 0.65) : 0.1 * s * (1 - r);
  ty = flip * lerp(lerp(0, -0.5, w), 0.42, s) * (1 - r * 0.75);
  z = -0.15 - 0.3 * w * (1 - s);
  return { x, z, ty, tx };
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

  // legs (pivot at hip)
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(0.14 * side, 0.98, 0);
    const geo = new THREE.CapsuleGeometry(0.105, 0.58, 4, 10);
    geo.translate(0, -0.4, 0);
    const leg = new THREE.Mesh(geo, mats.armorDark);
    leg.castShadow = true;
    hip.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.3), mats.leather);
    boot.position.set(0, -0.84, 0.05); boot.castShadow = true;
    hip.add(boot);
    bodyG.add(hip);
    return hip;
  }
  const legR = makeLeg(1), legL = makeLeg(-1);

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

  // arms (pivot at shoulder)
  function makeArm(side, withSword) {
    const sh = new THREE.Group();
    sh.position.set(0.36 * side, 0.56, 0);
    const geo = new THREE.CapsuleGeometry(0.09, 0.36, 4, 10);
    geo.translate(0, -0.26, 0);
    const arm = new THREE.Mesh(geo, mats.armor);
    arm.castShadow = true;
    sh.add(arm);
    const elbow = add(sh, new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mats.armorDark), 0, -0.3, 0);
    const gauntlet = add(sh, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.11), mats.leather), 0, -0.52, 0);
    torsoG.add(sh);
    let swordG = null;
    if (withSword) {
      swordG = makeSword(swordLen, swordWidth, mats);
      swordG.position.set(0, -0.56, 0.02);
      sh.add(swordG);
    }
    return { sh, swordG };
  }
  const armR = makeArm(1, true);
  const armL = makeArm(-1, false);

  // shield on left forearm
  let shieldG = null;
  if (shield) {
    shieldG = new THREE.Group();
    shieldG.position.set(-0.06, -0.38, 0.13);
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
    armL.sh.add(shieldG);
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
    armR: armR.sh, armL: armL.sh, swordG: armR.swordG, swordTip: armR.swordG?.userData.tip,
    legR, legL, shieldG, cape, chestObj, eyeMat, mats,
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
  rig.setFade(1);
  rig.group.visible = true;
}

// Central procedural pose driver. ent.anim fields:
// speed, attack {t,dur,type,flip}|null, rollT (-1 off, else 0..1), parryT, drinkT,
// hurt (0..1), flash (0..1), stagger (bool), dormant (0..1), deathT (null or seconds), tele (bool), headYaw
export function animateHumanoid(ent, dt, time) {
  const rig = ent.rig, A = ent.anim;
  const speedNorm = clamp((A.speed || 0) / 5, 0, 1);
  ent.moveBlend = lerp(ent.moveBlend || 0, (A.speed > 0.4 && A.rollT < 0 && A.deathT == null) ? clamp(A.speed / 4.5, 0.25, 1) : 0, Math.min(1, dt * 7));
  const mb = ent.moveBlend;
  ent.walkPhase = (ent.walkPhase || 0) + dt * (3.2 + (A.speed || 0) * 1.75) * (0.3 + 0.7 * mb);
  const sw = Math.sin(ent.walkPhase);

  // ---- death ----
  if (A.deathT != null) {
    const p = clamp(A.deathT / 0.85, 0, 1);
    const e = 1 - Math.pow(1 - p, 2.2);
    rig.fallG.rotation.x = -e * Math.PI * 0.5;
    rig.rollG.rotation.set(0, 0, 0);
    rig.armR.rotation.set(lerp(rig.armR.rotation.x, -0.4, dt * 6), 0, lerp(rig.armR.rotation.z, 0.7, dt * 6));
    rig.armL.rotation.set(lerp(rig.armL.rotation.x, -0.3, dt * 6), 0, lerp(rig.armL.rotation.z, -0.5, dt * 6));
    rig.legR.rotation.x = lerp(rig.legR.rotation.x, 0.15, dt * 5);
    rig.legL.rotation.x = lerp(rig.legL.rotation.x, -0.1, dt * 5);
    rig.torsoG.rotation.set(0, 0, 0);
    rig.headG.rotation.set(0.3, 0, 0);
    rig.eyeMat.emissiveIntensity = 0.15;
    return;
  }
  rig.fallG.rotation.x = 0;

  // ---- base pose values ----
  let armRX = -0.35 + sw * 0.34 * mb - speedNorm * 0.15;
  let armRZ = -0.14;
  let armLX = -0.5 - sw * 0.3 * mb;
  let armLZ = 0.3;
  if (rig.shieldG) { armLX = -0.62; armLZ = 0.42; }
  let torsoX = (ent.hunch || 0) + speedNorm * 0.13 + Math.sin(time * 1.6 + (ent.phaseSeed || 0)) * 0.012;
  let torsoY = 0;
  let headX = -(ent.hunch || 0) * 0.7;
  let headY = A.headYaw || 0;
  let legRX = sw * 0.62 * mb, legLX = -sw * 0.62 * mb;
  let bodyY = -0.62 + Math.abs(Math.sin(ent.walkPhase)) * 0.055 * mb + Math.sin(time * 1.6 + (ent.phaseSeed || 0)) * 0.008;

  // ---- attack ----
  if (A.attack) {
    const p = attackPose(A.attack.type, clamp(A.attack.t / A.attack.dur, 0, 1), A.attack.flip || 1);
    armRX = p.x; armRZ = p.z; torsoY = p.ty; torsoX += p.tx;
    legRX = lerp(legRX, 0.28, 0.6); legLX = lerp(legLX, -0.2, 0.6);
  }

  // ---- parry ----
  if (A.parryT != null && A.parryT >= 0) {
    const t = A.parryT;
    const raise = ss(0, 0.18, t) * (1 - ss(0.55, 1, t));
    armRX = lerp(armRX, -1.15, raise);
    armRZ = lerp(armRZ, 1.15, raise);
    torsoY = lerp(torsoY, -0.4, raise);
  }

  // ---- drink ----
  if (A.drinkT != null && A.drinkT >= 0) {
    const t = A.drinkT;
    const raise = ss(0.05, 0.3, t) * (1 - ss(0.8, 1, t));
    armLX = lerp(armLX, -2.05, raise);
    armLZ = lerp(armLZ, 0.12, raise);
    headX = lerp(headX, -0.38, raise);
    torsoX += 0.08 * raise;
  }

  // ---- hurt flinch ----
  if (A.hurt > 0) {
    torsoX -= A.hurt * 0.4;
    headX -= A.hurt * 0.45;
    armRX += A.hurt * 0.5;
    armLX += A.hurt * 0.4;
  }

  // ---- stagger ----
  if (A.stagger) {
    bodyY -= 0.3;
    torsoX += 0.42;
    headX += 0.5;
    armRX = -0.15; armLX = -0.25; armRZ = -0.05; armLZ = 0.1;
    legRX = 0.45; legLX = -0.55;
    torsoY = Math.sin(time * 2.2) * 0.07;
  }

  // ---- dormant (boss idle) ----
  const dorm = A.dormant || 0;
  if (dorm > 0) {
    bodyY -= 0.16 * dorm;
    torsoX += 0.16 * dorm;
    headX += 0.55 * dorm;
    armRX = lerp(armRX, 0.08, dorm);
    armRZ = lerp(armRZ, -0.05, dorm);
    legRX = lerp(legRX, 0.12, dorm); legLX = lerp(legLX, -0.08, dorm);
  }

  // ---- roll ----
  const rolling = A.rollT != null && A.rollT >= 0;
  if (rolling) {
    const t = clamp(A.rollT, 0, 1);
    rig.rollG.rotation.x = t * Math.PI * 2;
    rig.rollG.position.y = 0.62 + Math.sin(t * Math.PI) * 0.3;
    legRX = -0.95; legLX = -0.7;
    armRX = -0.9; armLX = -0.8;
    torsoX = 0.25; headX = 0.3;
  } else {
    rig.rollG.rotation.x *= Math.max(0, 1 - dt * 18);
    rig.rollG.position.y = 0.62;
  }

  // ---- apply ----
  rig.bodyG.position.y = bodyY;
  rig.torsoG.rotation.set(torsoX, torsoY, 0);
  rig.torsoG.position.y = 0.98;
  rig.headG.rotation.set(headX, headY, 0);
  rig.armR.rotation.set(armRX, 0, armRZ);
  rig.armL.rotation.set(armLX, 0, armLZ);
  rig.legR.rotation.x = legRX;
  rig.legL.rotation.x = legLX;
  if (rig.swordG) rig.swordG.rotation.x = Math.PI; // blade continues the forearm line

  // ---- hit flash ----
  if (A.flash > 0) {
    const f = clamp(A.flash, 0, 1);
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

  // ---- cape cloth ----
  if (rig.cape) {
    const pos = rig.cape.mesh.geometry.attributes.position;
    const base = rig.cape.base;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1];
      const row = clamp(-by / 1.05, 0, 1);
      const sway = Math.sin(time * 3.4 - row * 4.5 + ent.walkPhase * 0.6 + (ent.phaseSeed || 0)) * 0.07 * row;
      const lift = rolling ? row * 0.38 : 0;
      pos.setXYZ(i,
        bx + Math.sin(time * 2.2 + row * 3) * 0.025 * row * (1 + speedNorm * 1.6),
        by,
        base[i * 3 + 2] - row * (0.1 + speedNorm * 0.5) + sway + lift);
    }
    pos.needsUpdate = true;
    rig.cape.mesh.geometry.computeVertexNormals();
  }
}
