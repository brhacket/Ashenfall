import * as THREE from 'three';
import { TEX, rep } from './textures.js';
import { buildVolumetrics } from './volumetrics.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];

export const BONFIRE_POS = new THREE.Vector3(2.7, 0, 23.5);
export const SPAWN_POS = new THREE.Vector3(0, 0, 27);
export const ARENA_LIM = 36.2;

export function buildWorld(scene, { ashCount = 850, mobile = false } = {}) {
  const colliders = [];
  const flames = []; // {group, planes, light, base, phase, swordMat}
  const fogs = [];
  const clouds = []; // {group, speed}
  const grassUniform = { value: 0 }; // shared wind time for grass + flowers

  /* ---------- sky, stars, moon ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x4f83c4) },
        mid: { value: new THREE.Color(0xf49a8e) },
        hor: { value: new THREE.Color(0xffc98f) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 hor;
        void main(){ float h = normalize(vP).y;
          vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.10, 0.55, h)) : mix(hor, mid, smoothstep(-0.08, 0.18, h));
          gl_FragColor = vec4(c, 1.0); }`,
    })
  );
  scene.add(sky);

  {
    const n = 750, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(rnd(0.05, 1));
      const r = 290;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph);
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xcdd8ff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false,
    }));
    stars.visible = false; // daylight now — no stars
    scene.add(stars);
  }

  const moonDir = new THREE.Vector3(-0.62, 0.26, 0.60).normalize(); // sun ~16 deg up in the WSW: raking warm light on the facade, long shadows across the court
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe3a8, fog: false, toneMapped: false }));
  moon.material.color.multiplyScalar(2.4);
  moon.position.copy(moonDir).multiplyScalar(290);
  moon.lookAt(0, 0, 0);
  scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: TEX.glow, color: 0xffbe78, transparent: true, opacity: 0.6, fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  moonGlow.scale.setScalar(95);
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  /* ---------- blocky voxel clouds: flat Minecraft-style slabs, sunset-lit ---------- */
  {
    const cloudMats = [0xffedda, 0xffe3cf, 0xf7e3d8].map(c =>
      new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true, emissive: c, emissiveIntensity: 0.10 }));
    for (let i = 0; i < (mobile ? 7 : 11); i++) {
      const g = new THREE.Group();
      const puffs = 3 + ((Math.random() * 4) | 0);
      let x = 0;
      for (let j = 0; j < puffs; j++) {
        const w2 = rnd(16, 40), h2 = rnd(2.2, 4.2), d2 = rnd(7, 15);
        const m = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), pick(cloudMats));
        m.position.set(x + w2 / 2, rnd(-0.7, 0.7), rnd(-3, 3));
        g.add(m);
        x += w2 * rnd(0.5, 0.78);
      }
      const ang = rnd(0, Math.PI * 2), rad = rnd(150, 240);
      g.position.set(Math.cos(ang) * rad, rnd(55, 92), Math.sin(ang) * rad);
      g.rotation.y = rnd(0, Math.PI);
      scene.add(g);
      clouds.push({ group: g, speed: rnd(0.7, 1.6) });
    }
  }

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x8fb4e8, 0x6e5a38, 0.78));
  const moonLight = new THREE.DirectionalLight(0xff9a4d, 3.0);
  moonLight.position.copy(moonDir).multiplyScalar(70);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(moonLight.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 10, far: 180 });
  moonLight.shadow.camera.updateProjectionMatrix();
  moonLight.shadow.bias = -0.0004;
  moonLight.shadow.intensity = 0.82;
  moonLight.shadow.normalBias = 0.05;
  scene.add(moonLight);
  scene.add(new THREE.AmbientLight(0xbdd0f0, 0.16));

  let volumetrics;
  try {
    volumetrics = buildVolumetrics(scene, { moonDir, mobile });
  } catch (e) {
    console.error('Volumetrics unavailable, continuing without it:', e);
    volumetrics = { fxObjects: [], update() {}, setFogDetail() {} };
  }

  /* ---------- shared materials ---------- */
  // Texture carries the colour (near-white tints) — the old dark blue-grey
  // tiles multiplied by beige tints were the muddy mauve bathroom look.
  const floorMat = new THREE.MeshStandardMaterial({
    map: rep(TEX.floor, 18, 18), color: 0xd9c6a8,
    roughnessMap: rep(TEX.floorRough, 18, 18), normalMap: rep(TEX.floorNormal, 18, 18),
    normalScale: new THREE.Vector2(0.75, 0.75), roughness: 1.0, metalness: 0.0,
  });
  const floorOuterMat = new THREE.MeshStandardMaterial({ map: rep(TEX.ground, 70, 70), color: 0xffffff, roughness: 1 });
  const wallMat = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 2, 1), color: 0xf2f4ff, roughness: 0.95, bumpMap: rep(TEX.wall, 2, 1), bumpScale: 0.6 });
  const stoneDark = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 1), color: 0xa89880, roughness: 0.97 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x3a4a68, roughness: 0.9, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ map: TEX.wood, roughness: 0.95 });
  const barkMat = new THREE.MeshStandardMaterial({ map: TEX.bark, color: 0x9a7a58, roughness: 1 });
  const statueMat = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 2), color: 0xcac2b2, roughness: 0.9 });

  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };
  const box = (w, h, d, mat, x, y, z, ry = 0) => {
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
  };

  /* ---------- ground ---------- */
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), floorOuterMat);
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.06; outer.receiveShadow = true;
  scene.add(outer);
  const slab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(79, 0.3, 79), floorMat));
  slab.position.y = -0.14; slab.castShadow = false;
  scene.add(slab);

  /* ---------- perimeter ruined walls ---------- */
  function wallRun(cx, cz, len, ry) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz); g.rotation.y = ry;
    const seg = 6;
    for (let x = -len / 2; x < len / 2; x += seg) {
      const h = rnd(2.5, 3.7);
      const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(seg, h, 1.3), wallMat));
      m.position.set(x + seg / 2, h / 2, 0);
      g.add(m);
      if (Math.random() < 0.55) { // broken chunk on top / fallen at base
        const c = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rnd(0.8, 1.8), rnd(0.4, 0.9), 1.2), stoneDark));
        if (Math.random() < 0.5) { c.position.set(x + rnd(1, 5), h + 0.3, rnd(-0.2, 0.2)); c.rotation.z = rnd(-0.2, 0.2); }
        else { c.position.set(x + rnd(1, 5), 0.35, rnd(1.4, 2.4) * (Math.random() < 0.5 ? 1 : -1)); c.rotation.set(rnd(0, 3), rnd(0, 3), 0); }
        g.add(c);
      }
    }
    scene.add(g);
  }
  wallRun(0, 38, 78, 0);            // south (gate gap is decorative, clamp keeps player in)
  wallRun(-38, 0, 78, Math.PI / 2); // west
  wallRun(38, 0, 78, Math.PI / 2);  // east
  // north is the cathedral facade

  function tower(x, z, roof = true) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 10.5, 10), wallMat));
    body.position.y = 5.25; g.add(body);
    const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.5, 0.8, 10), stoneDark));
    rim.position.y = 10.4; g.add(rim);
    if (roof) {
      const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(3.1, 4.2, 10), slateMat));
      cone.position.y = 12.8; g.add(cone);
    } else {
      const stub = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, 1.6, 10), wallMat));
      stub.position.set(0.3, 11.4, 0); stub.rotation.z = 0.09; g.add(stub);
    }
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 1.1),
      new THREE.MeshBasicMaterial({ color: 0xcf8a34, toneMapped: false }));
    slit.material.color.multiplyScalar(0.7);
    slit.position.set(0, 7.6, 2.42); g.add(slit);
    scene.add(g);
    return g;
  }
  tower(-38, -38, true); tower(38, -38, false);
  tower(-38, 38, false); tower(38, 38, true);

  /* ---------- cathedral facade (north) ---------- */
  {
    const g = new THREE.Group();
    const mainWall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(46, 15, 2.4), wallMat));
    mainWall.material = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 7, 2.4), roughness: 0.95, bumpMap: rep(TEX.wall, 7, 2.4), bumpScale: 0.7 });
    mainWall.position.set(0, 7.5, -38.5); g.add(mainWall);
    for (let x = -21; x <= 21; x += 4.2) { // jagged broken roofline
      const h = rnd(0.5, 2.6);
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rnd(3, 4.4), h, 2.2), stoneDark));
      b.position.set(x + rnd(-0.5, 0.5), 15 + h / 2 - 0.2, -38.5); g.add(b);
    }
    const pediment = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 9, 4.5, 3, 1), stoneDark));
    pediment.rotation.set(0, Math.PI / 2, 0); pediment.scale.set(1, 1, 0.28);
    pediment.position.set(0, 16.6, -38.4); g.add(pediment);

    const winMat = new THREE.MeshBasicMaterial({ map: TEX.window, transparent: true, toneMapped: false, side: THREE.DoubleSide });
    const mkWin = (w2, h2, x, y, bright) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), winMat.clone());
      m.material.color.setScalar(bright);
      m.position.set(x, y, -37.2); g.add(m); return m;
    };
    mkWin(6.4, 9.6, 0, 8.2, 1.5);
    mkWin(3.2, 5.6, -11, 7.4, 0.85);
    mkWin(3.2, 5.6, 11, 7.4, 1.1);
    mkWin(2.4, 4.2, -18, 6.6, 0.4);
    mkWin(2.4, 4.2, 18, 6.6, 0.65);

    const rose = new THREE.Mesh(new THREE.CircleGeometry(2.9, 28),
      new THREE.MeshBasicMaterial({ map: TEX.rose, transparent: true, toneMapped: false }));
    rose.material.color.setScalar(1.35);
    rose.position.set(0, 13.4, -37.2); g.add(rose);

    // great door (sealed, glowing cracks of light)
    const door = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5, 7, 0.5),
      new THREE.MeshStandardMaterial({ map: TEX.wood, color: 0x8a7a66, roughness: 0.9 })));
    door.position.set(0, 3.5, -37.1); g.add(door);
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 6.6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.1, 0.25), toneMapped: false }));
    crack.position.set(0, 3.4, -36.82); g.add(crack);

    [-16, 16].forEach(x => { // facade towers
      const t = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3, 3.5, 17, 12), wallMat));
      t.position.set(x, 8.5, -38.5); g.add(t);
      const cap = shadowed(new THREE.Mesh(new THREE.ConeGeometry(3.8, 5, 12), slateMat));
      cap.position.set(x, 19.4, -38.5); if (x > 0) { cap.rotation.z = 0.16; cap.position.x += 0.5; }
      g.add(cap);
    });
    [-7.5, 7.5].forEach(x => { // buttresses
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.6, 11, 2.6), stoneDark));
      b.position.set(x, 5.5, -37.6); b.rotation.x = 0.13; g.add(b);
    });
    scene.add(g);

    // (moonlight god-ray shafts now live in src/volumetrics.js)
  }

  /* ---------- south fog gate ---------- */
  {
    const fogMat = new THREE.MeshBasicMaterial({ map: TEX.smoke, color: 0xaebdd6, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(13, 6), fogMat);
    f1.position.set(0, 2.8, 40.5); scene.add(f1); fogs.push(f1);
    const f2 = f1.clone(); f2.position.set(0, 2.8, 41.4); f2.rotation.y = Math.PI; f2.material = fogMat.clone();
    scene.add(f2); fogs.push(f2);
    [-4.2, 4.2].forEach(x => {
      box(1.4, 5.4, 1.4, stoneDark, x, 2.7, 39.5);
      colliders.push({ x, z: 39.5, r: 1.1 });
    });
    const lintel = box(10.5, 1.1, 1.4, stoneDark, 0, 5.9, 39.5);
    lintel.rotation.z = 0.02;
  }

  /* ---------- pillars ---------- */
  function pillar(x, z, h, broken = false) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 1.9), stoneDark));
    base.position.y = 0.27; g.add(base);
    const colMat = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 2), roughness: 0.92, bumpScale: 0.5 });
    const col = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, h, 14), colMat));
    col.position.y = 0.55 + h / 2; g.add(col);
    [0.85, 0.55 + h - 0.3].forEach(y => {
      const ring = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.28, 14), stoneDark));
      ring.position.y = y; g.add(ring);
    });
    if (!broken) {
      const cap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 1.8), stoneDark));
      cap.position.y = 0.55 + h + 0.25; g.add(cap);
    } else {
      const fall = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 2.6, 14), colMat));
      fall.rotation.set(Math.PI / 2, 0, rnd(0, 3));
      fall.position.set(rnd(1.6, 2.6), 0.62, rnd(-1, 1)); g.add(fall);
      colliders.push({ x: x + fall.position.x, z: z + fall.position.z, r: 1.4 });
    }
    scene.add(g);
    colliders.push({ x, z, r: 1.25 });
  }
  pillar(-11, 13, 6.4); pillar(11, 13, 6.4);
  pillar(-11, 1, 4.6, true); pillar(11, 1, 6.4);
  pillar(-11, -11, 6.4); pillar(11, -11, 4.2, true);
  pillar(-17, -20, 5.2, true); pillar(17, -20, 6.8);

  /* ---------- ruined side arches ---------- */
  function arch(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    [-2.6, 2.6].forEach(lx => {
      const c = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1, 5, 1.1), stoneDark));
      c.position.set(lx, 2.5, 0); g.add(c);
      colliders.push({ x: x + Math.cos(ry) * lx, z: z - Math.sin(ry) * lx, r: 1.0 });
    });
    const beam = shadowed(new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.9, 1.2), stoneDark));
    beam.position.y = 5.3; beam.rotation.z = 0.03; g.add(beam);
    const chunk = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 1.1), stoneDark));
    chunk.position.set(-1.4, 6.05, 0); chunk.rotation.z = 0.35; g.add(chunk);
    scene.add(g);
  }
  arch(-19, 12, Math.PI / 2); arch(19, -6, Math.PI / 2); arch(-19, -18, Math.PI / 2);

  /* ---------- guardian statues flanking the boss ground ---------- */
  function statue(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    const ped = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 1.7), stoneDark));
    ped.position.y = 0.55; g.add(ped);
    const robe = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.85, 2.3, 9), statueMat));
    robe.position.y = 2.2; g.add(robe);
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), statueMat));
    head.position.y = 3.55; head.scale.y = 1.2; g.add(head);
    const hood = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 9), statueMat));
    hood.position.set(0, 3.75, -0.12); hood.rotation.x = 0.35; g.add(hood);
    const sword = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.2, 0.03), statueMat));
    sword.position.set(0.55, 2.1, 0.35); sword.rotation.x = 0.25; g.add(sword);
    scene.add(g);
    colliders.push({ x, z, r: 1.35 });
  }
  statue(-6.5, -25, 0.35); statue(6.5, -25, -0.35);

  /* ---------- dead trees ---------- */
  function tree(x, z, s = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd(0, 6.3);
    let parent = g, y = 0, tilt = rnd(-0.14, 0.14);
    const trunkH = 3.1 * s;
    const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.38 * s, trunkH, 7), barkMat));
    trunk.position.y = trunkH / 2; trunk.rotation.z = tilt; g.add(trunk);
    y = trunkH * 0.92;
    const tips = [];
    for (let i = 0; i < 6; i++) {
      const len = rnd(1.3, 2.3) * s;
      const br = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.025 * s, 0.09 * s, len, 5), barkMat));
      const a = (i / 6) * Math.PI * 2 + rnd(-0.4, 0.4);
      br.position.set(Math.cos(a) * len * 0.3, y + len * 0.32, Math.sin(a) * len * 0.3);
      br.rotation.set(Math.sin(a) * rnd(0.7, 1.1), 0, -Math.cos(a) * rnd(0.7, 1.1));
      g.add(br);
      tips.push([br.position.x + Math.cos(a) * len * 0.5, y + len * 0.62, br.position.z + Math.sin(a) * len * 0.5]);
    }
    tips.slice(0, 3).forEach(([tx, ty, tz]) => {
      const len = rnd(0.7, 1.2) * s;
      const br = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.012 * s, 0.04 * s, len, 5), barkMat));
      br.position.set(tx, ty + len * 0.25, tz);
      br.rotation.set(rnd(-0.9, 0.9), 0, rnd(-0.9, 0.9));
      g.add(br);
    });
    scene.add(g);
    colliders.push({ x, z, r: 0.85 * s });
  }
  tree(-21, 24, 1.15); tree(20, 20, 0.95); tree(-24, -3, 1.3);
  tree(24, -14, 1.05); tree(-15, -27, 0.9); tree(15, 28, 1.2); tree(26, 4, 0.8);

  /* ---------- rubble & ash tufts (instanced) ---------- */
  {
    const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 1), color: 0xa79a83, roughness: 1, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, mobile ? 90 : 150);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    let placed = 0, guard = 0;
    while (placed < rocks.count && guard++ < 3000) {
      const x = rnd(-35, 35), z = rnd(-35, 35);
      if (Math.hypot(x, z - 24) < 4 || Math.hypot(x, z) < 3) continue;
      e.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); q.setFromEuler(e);
      const s = rnd(0.25, 1.15);
      sc.set(s, s * rnd(0.45, 0.75), s);
      v.set(x, 0.12 * s, z);
      m4.compose(v, q, sc);
      rocks.setMatrixAt(placed++, m4);
    }
    rocks.castShadow = true; rocks.receiveShadow = true;
    scene.add(rocks);

    /* ----- vegetation (rebuilt from research) -----
       Stone/earth texture carries the colour read; instanced clump geometry
       carries the silhouette. Blades are tapered, forward-curved planes with a
       dark-root -> bright-tip vertex gradient (fake AO at the root), wind phase
       from world position weighted by height. Palette is Minecraft plains/
       forest/savanna tints (#91BD59 / #79C05A / #BFB755) — muted, because
       saturated grass reads as neon. Growth clusters at pillar bases, wall
       feet, tree roots and rubble — never as decals on the paving. */
    const vegAnchors = []; // {x, z, r}
    const addAnchor = (x, z, r) => vegAnchors.push({ x, z, r });
    [[-11, 13], [11, 13], [-11, 1], [11, 1], [-11, -11], [11, -11], [-17, -20], [17, -20],
     [-6.5, -25], [6.5, -25], [-19, 12], [19, -6], [-19, -18], [-8, 9], [8, 9], [-8, -9], [8, -9], [-13, -21], [13, -21]]
      .forEach(([x, z]) => addAnchor(x, z, rnd(1.6, 2.8)));
    [[-21, 24], [20, 20], [-24, -3], [24, -14], [-15, -27], [15, 28], [26, 4]]
      .forEach(([x, z]) => addAnchor(x, z, rnd(1.8, 3.2))); // dead-tree roots
    for (let i = 0; i < 30; i++) { // overgrowth along the wall feet
      const side = (Math.random() * 4) | 0, t = rnd(-34, 34);
      if (side === 0) addAnchor(t, rnd(-36.4, -34.6), rnd(2, 3.4));
      else if (side === 1) addAnchor(t, rnd(34.6, 36.4), rnd(2, 3.4));
      else if (side === 2) addAnchor(rnd(-36.4, -34.6), t, rnd(2, 3.4));
      else addAnchor(rnd(34.6, 36.4), t, rnd(2, 3.4));
    }
    for (let i = 0; i < 16; i++) addAnchor(rnd(-32, 32), rnd(-32, 32), rnd(1.4, 2.6)); // rubble pockets
    const flowerPatches = [ // ONE muted colour per patch — rainbow mixes read as mess
      { x: -13.5, z: 15, c: 0xe8d284 }, { x: 13.5, z: 15, c: 0xe8d284 },
      { x: -14, z: -1, c: 0xd98a9e }, { x: 14, z: -2, c: 0xf0e7d3 },
      { x: -13.5, z: -14, c: 0x9db4dd }, { x: 13.5, z: -14, c: 0xd98a9e },
      { x: -22, z: 24, c: 0xc0aede }, { x: 21, z: 22, c: 0xe8a37c },
      { x: -8, z: -28, c: 0xf0e7d3 }, { x: 8, z: -28, c: 0xe8d284 },
      { x: -25, z: 6, c: 0xe8d284 }, { x: 25, z: 6, c: 0xd98a9e },
      { x: -17, z: -26, c: 0x9db4dd }, { x: 17, z: -26, c: 0xf0e7d3 },
    ];
    flowerPatches.forEach(p => addAnchor(p.x, p.z, rnd(1.6, 2.4)));

    const clearOfProps = (x, z, pad = 0.25) => {
      if (Math.hypot(x - BONFIRE_POS.x, z - BONFIRE_POS.z) < 2.2) return false;
      for (const c of colliders) { const dx = x - c.x, dz = z - c.z, rr = c.r + pad; if (dx * dx + dz * dz < rr * rr) return false; }
      return true;
    };

    // One blade: tapered, forward-curved plane; gradient baked into vertex colour.
    const bladeBase = new THREE.PlaneGeometry(0.13, 0.58, 1, 3);
    bladeBase.translate(0, 0.29, 0);
    {
      const p = bladeBase.attributes.position;
      const cols = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const yy = p.getY(i) / 0.58;
        p.setX(i, p.getX(i) * (1 - yy * 0.85)); // taper to a point
        p.setZ(i, yy * yy * 0.16); // curve forward
        const v = 0.33 + yy * 0.85; // dark root -> bright tip
        cols[i * 3] = v; cols[i * 3 + 1] = v; cols[i * 3 + 2] = v;
      }
      bladeBase.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      bladeBase.computeVertexNormals();
    }
    const clumpGeos = []; // 9 blades merged into one instanced clump
    for (let j = 0; j < 9; j++) {
      const g2 = bladeBase.clone();
      const a = rnd(0, Math.PI * 2), rr = Math.sqrt(Math.random()) * 0.1;
      const m4b = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.22, 0.22), rnd(0, Math.PI * 2), rnd(-0.22, 0.22))),
        new THREE.Vector3(1, rnd(0.75, 1.3), 1));
      g2.applyMatrix4(m4b);
      clumpGeos.push(g2);
    }
    const clumpGeo = mergeGeometries(clumpGeos);

    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    grassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrassTime = grassUniform;
      sh.vertexShader = 'uniform float uGrassTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float gPhase = instanceMatrix[3][0] * 0.9 + instanceMatrix[3][2] * 0.7;
          float gH = clamp(position.y / 0.58, 0.0, 1.3);
          float gWave = sin(uGrassTime * 1.6 + gPhase) + 0.45 * sin(uGrassTime * 2.7 + gPhase * 1.7);
          transformed.x += gWave * 0.05 * gH * gH; // root planted, tip travels — neighbouring blades sway together in gusts
          transformed.z += cos(uGrassTime * 1.25 + gPhase * 1.3) * 0.032 * gH * gH;
        #endif`);
    };
    const grassCount = mobile ? 1700 : 3600;
    const clumps = new THREE.InstancedMesh(clumpGeo, grassMat, grassCount);
    clumps.frustumCulled = false;
    const grassPalette = [0x5f9e4a, 0x6fae52, 0x4e8a3e, 0x5f9e4a, 0x79c05a, 0x91bd59, 0xbfb755];
    {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      let placed = 0, guard = 0;
      while (placed < grassCount && guard++ < grassCount * 30) {
        let x, z;
        if (Math.random() < 0.78) { // clustered at anchors (roots, bases, wall feet)
          const an = pick(vegAnchors);
          const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * an.r;
          x = an.x + Math.cos(a) * r; z = an.z + Math.sin(a) * r;
        } else { // sparse crack growth, kept mostly off the centre court
          x = rnd(-36, 36); z = rnd(-36, 36);
          if (Math.abs(x) < 3.6 && z > -32 && z < 32 && Math.random() < 0.85) continue;
        }
        if (Math.abs(x) > 36.5 || Math.abs(z) > 36.5) continue;
        if (!clearOfProps(x, z)) continue;
        e.set(rnd(-0.12, 0.12), rnd(0, Math.PI * 2), rnd(-0.12, 0.12)); q.setFromEuler(e);
        const s = rnd(0.85, 1.55);
        sc.set(s, s * rnd(0.75, 1.3), s);
        v.set(x, 0.01, z);
        m4.compose(v, q, sc);
        clumps.setMatrixAt(placed, m4);
        const col = new THREE.Color(pick(grassPalette));
        col.offsetHSL(rnd(-0.015, 0.02), rnd(-0.03, 0.03), rnd(-0.045, 0.045));
        clumps.setColorAt(placed, col);
        placed++;
      }
      clumps.count = placed;
    }
    if (clumps.instanceColor) clumps.instanceColor.needsUpdate = true;
    clumps.receiveShadow = true;
    scene.add(clumps);
    volumetrics.fxObjects.push(clumps); // blades stay out of the SSAO prepasses

    /* ----- flowers: small voxel heads at grass height, one colour per patch ----- */
    const flowerData = [];
    for (const p of flowerPatches) {
      const n = mobile ? 12 : 22;
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * rnd(0.6, 1.7);
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r * 0.8;
        if (!clearOfProps(x, z, 0.15)) continue;
        const col = new THREE.Color(Math.random() < 0.82 ? p.c : 0xf0e7d3);
        col.offsetHSL(rnd(-0.015, 0.015), rnd(-0.04, 0.04), rnd(-0.04, 0.04));
        flowerData.push({ x, z, s: rnd(0.95, 1.5), ry: rnd(0, Math.PI * 2), tilt: rnd(-0.14, 0.14), color: col });
      }
    }
    const xg = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m4x = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
      geo.applyMatrix4(m4x); return geo;
    };
    const stemGeos = [ // stem + two leaves, all boxes (consistent voxel facet size)
      xg(new THREE.BoxGeometry(0.035, 0.36, 0.035), 0, 0.18, 0),
      xg(new THREE.BoxGeometry(0.17, 0.03, 0.08), -0.08, 0.13, 0, 0, 0.4, 0.45),
      xg(new THREE.BoxGeometry(0.14, 0.03, 0.07), 0.07, 0.22, 0.02, 0.2, -0.7, -0.5),
    ];
    const petalGeos = []; // 5 tilted petals around a centre cube (separate mesh)
    for (let i = 0; i < 5; i++) {
      const pg = new THREE.BoxGeometry(0.085, 0.025, 0.13);
      pg.translate(0, 0, 0.085);
      pg.rotateX(-0.32); // tip lifts: volume from above, not a flat disc
      pg.rotateY((i / 5) * Math.PI * 2);
      pg.translate(0, 0.365, 0);
      petalGeos.push(pg);
    }
    const stemMesh = new THREE.InstancedMesh(mergeGeometries(stemGeos),
      new THREE.MeshStandardMaterial({ color: 0x5d7f3a, roughness: 1 }), flowerData.length);
    const headMesh = new THREE.InstancedMesh(mergeGeometries(petalGeos),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), flowerData.length);
    const centerGeo = new THREE.BoxGeometry(0.075, 0.055, 0.075);
    centerGeo.translate(0, 0.36, 0);
    const centerMesh = new THREE.InstancedMesh(centerGeo,
      new THREE.MeshStandardMaterial({ color: 0xd9b85c, roughness: 0.9 }), flowerData.length);
    {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      flowerData.forEach((f, i) => {
        e.set(f.tilt, f.ry, f.tilt * 0.7); q.setFromEuler(e); // nod from the base, not spin in place
        sc.set(f.s, f.s, f.s);
        v.set(f.x, 0.01, f.z);
        m4.compose(v, q, sc);
        stemMesh.setMatrixAt(i, m4);
        headMesh.setMatrixAt(i, m4);
        centerMesh.setMatrixAt(i, m4);
        headMesh.setColorAt(i, f.color);
      });
    }
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    stemMesh.receiveShadow = true; headMesh.receiveShadow = true; centerMesh.receiveShadow = true;
    stemMesh.frustumCulled = false; headMesh.frustumCulled = false; centerMesh.frustumCulled = false;
    scene.add(stemMesh, headMesh, centerMesh);
    volumetrics.fxObjects.push(stemMesh, headMesh, centerMesh);
  }

  /* ---------- props near bonfire: crates, barrels, spent swords ---------- */
  {
    const barrel = (x, z) => {
      const b = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 12), woodMat));
      b.position.set(x, 0.48, z); scene.add(b);
      [0.2, 0.75].forEach(y => {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.025, 6, 20),
          new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.5 }));
        band.rotation.x = Math.PI / 2; band.position.set(x, y, z); scene.add(band);
      });
      colliders.push({ x, z, r: 0.62 });
    };
    barrel(-3.4, 25.5); barrel(-4.2, 24.4); barrel(-3.7, 26.5);
    const crate = (x, z, y, ry, s = 1) => {
      const c = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1 * s, 1.1 * s, 1.1 * s), woodMat));
      c.position.set(x, y, z); c.rotation.y = ry; scene.add(c);
    };
    crate(4.6, 26.8, 0.55, 0.4); crate(4.7, 26.7, 1.62, 0.9, 0.9); crate(5.8, 25.9, 0.55, -0.2);
    colliders.push({ x: 4.8, z: 26.5, r: 1.2 });

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ae, metalness: 0.9, roughness: 0.4 });
    for (let i = 0; i < 7; i++) {
      const x = rnd(-30, 30), z = rnd(-30, 30);
      if (Math.hypot(x, z - 24) < 5) continue;
      const sw = new THREE.Group();
      const blade = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.02), bladeMat));
      blade.position.y = 0.15; sw.add(blade);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), bladeMat);
      guard.position.y = 0.58; sw.add(guard);
      sw.position.set(x, 0, z);
      sw.rotation.set(rnd(0.5, 0.95), rnd(0, 6.3), 0);
      scene.add(sw);
    }
  }

  /* ---------- flames helper ---------- */
  function makeFlame(x, y, z, scale, lightDist, lightBase, withLight = true) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const planes = [];
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * scale, 1.7 * scale),
        new THREE.MeshBasicMaterial({ map: TEX.flame, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      p.material.color.setRGB(1.5, 1.5, 1.5);
      p.position.y = 0.75 * scale;
      p.rotation.y = (i / 3) * Math.PI;
      g.add(p); planes.push(p);
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX.glow, color: 0xff8c3b, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(3.2 * scale);
    glow.position.y = 0.8 * scale;
    g.add(glow);
    // warm pool of firelight on the stone (fake radiosity: cheap, and it is
    // what makes a ring of flames read at night without a light per brazier)
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6 * scale, 24),
      new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xff8c3b, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = -y + 0.035;
    pool.renderOrder = 1;
    g.add(pool);
    let light = null;
    if (withLight) {
      light = new THREE.PointLight(0xff8c3b, lightBase, lightDist, 2);
      light.position.set(0, 1.1 * scale, 0);
      g.add(light);
    }
    scene.add(g);
    const entry = { group: g, planes, glow, pool, light, base: lightBase, phase: rnd(0, 20), scale };
    flames.push(entry);
    return entry;
  }

  /* ---------- braziers ---------- */
  function brazier(x, z, withLight = true, s = 0.85) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const stand = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 1.15, 8),
      new THREE.MeshStandardMaterial({ color: 0x2e3036, metalness: 0.7, roughness: 0.55 })));
    stand.position.y = 0.57; g.add(stand);
    const bowl = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.28, 0.38, 10), stand.material));
    bowl.position.y = 1.3; g.add(bowl);
    if (!withLight) { stand.castShadow = false; bowl.castShadow = false; }
    const coals = new THREE.Mesh(new THREE.CircleGeometry(0.5, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.55, 0.12), toneMapped: false }));
    coals.rotation.x = -Math.PI / 2; coals.position.y = 1.47; g.add(coals);
    scene.add(g);
    makeFlame(x, 1.42, z, s, 17, 14, withLight);
    colliders.push({ x, z, r: 0.75 });
  }
  brazier(-8, 9); brazier(8, 9); brazier(-8, -9); brazier(8, -9);
  brazier(-13, -21); brazier(13, -21);
  // perimeter ring of fire (visual flames + light pools; the inner ring above
  // carries the real point lights, keeping the light count sane on mobile)
  brazier(-19, 18, false, 1.05); brazier(19, 18, false, 1.05);
  brazier(-23, 2, false, 1.15); brazier(23, 2, false, 1.15);
  brazier(-19, -16, false, 1.05); brazier(19, -16, false, 1.05);
  brazier(-10, -29, false, 1.1); brazier(10, -29, false, 1.1);
  brazier(-14, 27, false, 0.95); brazier(14, 27, false, 0.95);

  /* ---------- the bonfire ---------- */
  let bonfireSwordMat;
  {
    const { x, z } = BONFIRE_POS;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const ashPile = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.5, 14),
      new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 1, flatShading: true }));
    ashPile.position.y = 0.22; ashPile.receiveShadow = true; g.add(ashPile);
    for (let i = 0; i < 6; i++) { // charred logs teepee
      const log = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.5, 6),
        new THREE.MeshStandardMaterial({ color: 0x1d1712, roughness: 1 })));
      const a = (i / 6) * Math.PI * 2;
      log.position.set(Math.cos(a) * 0.42, 0.42, Math.sin(a) * 0.42);
      log.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
      g.add(log);
    }
    const emberBed = new THREE.Mesh(new THREE.CircleGeometry(0.75, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.62, 0.14), toneMapped: false }));
    emberBed.rotation.x = -Math.PI / 2; emberBed.position.y = 0.34; g.add(emberBed);
    // coiled sword plunged into the ash — the bonfire blade
    bonfireSwordMat = new THREE.MeshStandardMaterial({
      color: 0xb9c2cd, metalness: 0.95, roughness: 0.28,
      emissive: 0xff7a26, emissiveIntensity: 1.4,
    });
    const sword = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.7, 0.025), bonfireSwordMat));
    sword.geometry.translate(0, 0.55, 0);
    sword.position.set(0, 0.1, 0); sword.rotation.x = 0.22; g.add(sword);
    const guard = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xc9a86a, metalness: 1, roughness: 0.35 })));
    guard.position.set(0, 1.18, -0.2); guard.rotation.x = 0.22; g.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 1 }));
    grip.position.set(0, 1.33, -0.23); grip.rotation.x = 0.22; g.add(grip);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.0, 0.25), toneMapped: false }));
    pommel.position.set(0, 1.47, -0.26); g.add(pommel);
    scene.add(g);
    const fl = makeFlame(x, 0.3, z, 1.35, 24, 34);
    fl.swordMat = bonfireSwordMat;
    colliders.push({ x, z, r: 1.35 });
  }

  /* ---------- drifting ash ---------- */
  const ASH_N = ashCount;
  const ashPos = new Float32Array(ASH_N * 3);
  const ashVel = new Float32Array(ASH_N * 2); // fall speed, sway phase
  for (let i = 0; i < ASH_N; i++) {
    ashPos[i * 3] = rnd(-45, 45);
    ashPos[i * 3 + 1] = rnd(0, 32);
    ashPos[i * 3 + 2] = rnd(-45, 45);
    ashVel[i * 2] = rnd(0.35, 1.1);
    ashVel[i * 2 + 1] = rnd(0, 6.3);
  }
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
  const ash = new THREE.Points(ashGeo, new THREE.PointsMaterial({
    map: TEX.glow, color: 0xd8c4a0, size: 0.08, transparent: true, opacity: 0.42, depthWrite: false,
  }));
  ash.frustumCulled = false;
  scene.add(ash);

  function updateAsh(dt, focus, time) {
    const p = ash.geometry.attributes.position.array;
    for (let i = 0; i < ASH_N; i++) {
      const j = i * 3;
      p[j + 1] -= ashVel[i * 2] * dt;
      p[j] += (0.55 + Math.sin(time * 0.7 + ashVel[i * 2 + 1]) * 0.35) * dt;
      p[j + 2] += Math.cos(time * 0.5 + ashVel[i * 2 + 1]) * 0.22 * dt;
      if (p[j + 1] < 0) p[j + 1] = 30;
      // wrap around the focus point in an 88-unit box
      let dx = p[j] - focus.x; if (dx > 44) p[j] -= 88; else if (dx < -44) p[j] += 88;
      let dz = p[j + 2] - focus.z; if (dz > 44) p[j + 2] -= 88; else if (dz < -44) p[j + 2] += 88;
    }
    ash.geometry.attributes.position.needsUpdate = true;
  }

  function updateFlames(dt, time) {
    for (const f of flames) {
      const flick = Math.sin(time * 11 + f.phase) * 0.12 + Math.sin(time * 23 + f.phase * 2.1) * 0.07 + Math.sin(time * 5 + f.phase) * 0.05;
      f.group.rotation.y += dt * 0.6;
      for (let i = 0; i < f.planes.length; i++) {
        const p = f.planes[i];
        p.scale.y = 1 + flick * (1 + i * 0.22);
        p.scale.x = 1 - flick * 0.35;
      }
      if (f.glow) f.glow.material.opacity = 0.3 + flick * 0.5;
      if (f.pool) f.pool.material.opacity = 0.09 + flick * 0.12;
      if (f.light) f.light.intensity = f.base * (0.9 + flick * 1.1);
      if (f.swordMat) f.swordMat.emissiveIntensity = 1.35 + Math.sin(time * 2.4) * 0.4 + flick;
    }
    fogs.forEach((f, i) => { f.material.opacity = 0.42 + Math.sin(time * 0.8 + i * 2) * 0.1; });
    for (const c of clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 260) c.group.position.x = -260;
    }
    grassUniform.value = time;
    volumetrics.update(dt, time);
  }

  return { colliders, flames, moonLight, updateAsh, updateFlames, fxObjects: volumetrics.fxObjects, setFogDetail: volumetrics.setFogDetail, ash };
}
