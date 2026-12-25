import * as THREE from 'three';
import { TEX, rep } from './textures.js';
import { buildVolumetrics } from './volumetrics.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];

export const BONFIRE_POS = new THREE.Vector3(2.7, 0, 23.5);
export const SPAWN_POS = new THREE.Vector3(0, 0, 27);
export const FALLEN_POS = new THREE.Vector3(-33.5, 0, 4.5); // the knight who came west before you
export const ARENA_LIM = 36.2;

export function buildWorld(scene, { ashCount = 850, mobile = false } = {}) {
  const colliders = [];
  const shortcutBlockers = []; // gate colliders removed when the shortcut opens
  let shortcutGateBars = null, gateOpen = false, gateY = 0;
  function openGate(instant = false) {
    gateOpen = true;
    if (instant) { gateY = -3.4; if (shortcutGateBars) shortcutGateBars.position.y = -3.4; }
  }
  const flames = []; // {group, planes, light, base, phase, swordMat}
  const fogs = [];
  const clouds = []; // {obj, speed} — drifting smoke-bank sprites
  const grassUniform = { value: 0 }; // shared wind time for grass + flowers
  const skyTimeU = { value: 0 }; // shared sky shader time
  const emberMats = [], smokeVents = [], banners = [], swingChains = []; // animated dressing

  /* ---------- Ashenfall sky: smoldering ash dome, smoke banks, ember sun ----------
     Layered skybox craft (dev research): gradient dome + drifting fbm smoke +
     a muted ember sun disc/halo + far silhouette ridges/towers that the fog
     melts into the horizon. Replaces the square-sun / slab-cloud Minecraft sky. */
  const moonDir = new THREE.Vector3(-0.62, 0.26, 0.60).normalize(); // low WSW ember sun
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        sunDir: { value: moonDir },
        uTime: skyTimeU,
        zen: { value: new THREE.Color(0x241e30) },
        mid: { value: new THREE.Color(0x5c4149) },
        low: { value: new THREE.Color(0x8a4f36) },
        hor: { value: new THREE.Color(0xc97a44) },
        sunCol: { value: new THREE.Color(0xff9a4d) },
        fogTint: { value: new THREE.Color(0xb0764e) },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 sunDir, zen, mid, low, hor, sunCol, fogTint;
        uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++){ v += a * vnoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.55; }
          return v;
        }
        void main(){
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = mix(hor, low, smoothstep(-0.02, 0.16, h));
          col = mix(col, mid, smoothstep(0.12, 0.42, h));
          col = mix(col, zen, smoothstep(0.38, 0.85, h));
          float sunAmt = max(dot(dir, sunDir), 0.0);
          vec2 suv = dir.xz / (0.28 + max(h, 0.0));
          float sm = fbm(suv * 1.1 + vec2(uTime * 0.010, uTime * 0.004));
          float sm2 = fbm(suv * 2.7 - vec2(uTime * 0.016, 0.0));
          float cloudBand = smoothstep(0.0, 0.25, h) * (1.0 - smoothstep(0.55, 0.95, h));
          col *= 1.0 - cloudBand * smoothstep(0.45, 0.85, sm) * 0.55; // dark smoke banks
          col += sunCol * pow(sunAmt, 5.0) * (0.25 + 0.75 * cloudBand * sm2) * 0.55; // ember-lit smoke
          float disc = smoothstep(0.99935, 0.99965, sunAmt);
          float halo = pow(sunAmt, 90.0) * 0.9 + pow(sunAmt, 8.0) * 0.30;
          float smokeBlock = 1.0 - cloudBand * smoothstep(0.35, 0.8, sm) * 0.75;
          col += (disc * 3.8 + halo) * sunCol * smokeBlock; // muted disc glowing through smoke
          col = mix(col, fogTint, (1.0 - smoothstep(-0.06, 0.10, h)) * 0.85); // ash horizon band
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  sky.frustumCulled = false;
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
    stars.visible = false; // ash-choked sky — no stars
    scene.add(stars);
  }

  /* Far silhouette ring: ridges + broken towers merged into ONE draw call,
     unlit and fog-melted — sells a huge dead world beyond the walls. */
  {
    const silGeos = [];
    const put = (geo, x, y, z, ry) => { geo.rotateY(ry); geo.translate(x, y, z); silGeos.push(geo); };
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rnd(-0.12, 0.12), rad = rnd(168, 238);
      const hgt = rnd(24, 60);
      put(new THREE.ConeGeometry(rnd(18, 38), hgt, 5 + ((Math.random() * 3) | 0)), Math.cos(a) * rad, hgt / 2 - 6, Math.sin(a) * rad, rnd(0, 3));
    }
    for (let i = 0; i < 7; i++) {
      const a = rnd(0, Math.PI * 2), rad = rnd(150, 210), hgt = rnd(26, 52);
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      put(new THREE.CylinderGeometry(rnd(2.6, 4.2), rnd(4, 6), hgt, 7), x, hgt / 2 - 4, z, rnd(0, 3));
      if (Math.random() < 0.6) put(new THREE.ConeGeometry(rnd(3.4, 5), rnd(7, 12), 7), x, hgt + 3, z, rnd(0, 3));
    }
    const sil = new THREE.Mesh(mergeGeometries(silGeos), new THREE.MeshBasicMaterial({ color: 0x3a2a24, fog: true }));
    sil.matrixAutoUpdate = false; sil.updateMatrix();
    scene.add(sil);
  }

  /* Drifting smoke banks: large soft sprites (fake volumetrics, a few calls). */
  {
    for (let i = 0; i < (mobile ? 7 : 11); i++) {
      const mat = new THREE.SpriteMaterial({ map: TEX.smokePuff, color: 0x9a7a62, transparent: true, opacity: rnd(0.16, 0.3), depthWrite: false, fog: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(rnd(90, 170), rnd(26, 46), 1);
      const ang = rnd(0, Math.PI * 2), rad = rnd(135, 230);
      sp.position.set(Math.cos(ang) * rad, rnd(52, 96), Math.sin(ang) * rad);
      mat.rotation = rnd(0, Math.PI);
      scene.add(sp);
      clouds.push({ obj: sp, speed: rnd(0.8, 2.0) });
    }
  }

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x767fb0, 0x6b4e33, 0.85));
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
  scene.add(new THREE.AmbientLight(0xc0a68e, 0.14));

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
  function wallRun(cx, cz, len, ry, gaps = []) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz); g.rotation.y = ry;
    const seg = 6;
    for (let x = -len / 2; x < len / 2; x += seg) {
      if (gaps.some(([a, b]) => x + seg / 2 > a && x + seg / 2 < b)) continue; // gate openings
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
  wallRun(-38, 0, 78, Math.PI / 2, [[-6.5, 3.5], [-25.5, -22.5]]); // west: main gate (world z -3..9) + shortcut (world z 21..27)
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

  /* ---------- Ashen Fields (Zone 2, west of the arena wall) ---------- */
  {
    const ashGround = new THREE.Mesh(new THREE.PlaneGeometry(78, 72),
      new THREE.MeshStandardMaterial({ map: rep(TEX.ground, 14, 13), color: 0xc9bda6, roughness: 1 }));
    ashGround.rotation.x = -Math.PI / 2;
    ashGround.position.set(-75, -0.02, -6.5); // covers x[-114,-36], z[-42.5,29.5]
    ashGround.receiveShadow = true;
    scene.add(ashGround);
    wallRun(-75, -42, 76, 0);               // north fence
    wallRun(-75, 28.5, 76, 0);              // south fence
    wallRun(-112, -6.5, 71, Math.PI / 2);   // west end wall
    tower(-112, -42, false); tower(-112, 28.5, true); tower(-58, -36, false);

    // solid west-wall colliders (visual wall segments have none; the clamp
    // alone would leak through the wall away from the gates)
    for (let z = -36; z <= 36; z += 3) {
      if (z > -4.5 && z < 10.5) continue;   // main gate opening
      if (z > 19.5 && z < 28.5) continue;   // shortcut opening
      colliders.push({ x: -38, z, r: 1.6 });
    }

    // main west gate (world z -3..9): stone posts + lintel
    box(1.5, 5.4, 1.5, stoneDark, -38, 2.7, -3.6);
    box(1.5, 5.4, 1.5, stoneDark, -38, 2.7, 9.6);
    colliders.push({ x: -38, z: -3.6, r: 1.15 }, { x: -38, z: 9.6, r: 1.15 });
    const gateLintel = box(1.3, 1.1, 14.8, stoneDark, -38, 5.7, 3);
    gateLintel.rotation.x = 0.015;

    // ruined bell tower landmark (sightline through the gate from the court)
    const bt = new THREE.Group(); bt.position.set(-94, 0, -16); scene.add(bt);
    const btBody = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.3, 4.3, 17, 12), wallMat));
    btBody.position.y = 8.5; bt.add(btBody);
    const btRim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.5, 1.0, 12), stoneDark));
    btRim.position.y = 17.2; bt.add(btRim);
    [-2.4, 2.4].forEach(dx => { // broken belfry stubs
      const stub = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.9), stoneDark));
      stub.position.set(dx, 18.6, 0); stub.rotation.z = dx > 0 ? 0.16 : -0.1; bt.add(stub);
    });
    const bellMat = new THREE.MeshStandardMaterial({ color: 0x7a5f36, metalness: 0.65, roughness: 0.45 });
    const bell = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 2.0, 2.7, 12), bellMat));
    bell.position.set(0.5, 15.6, 0.3); bell.rotation.z = 0.2; bt.add(bell);
    const bellCrown = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), bellMat));
    bellCrown.position.set(0.2, 17.2, 0.3); bt.add(bellCrown);
    for (let i = 0; i < 3; i++) { // fallen masonry at the base
      const chunk = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rnd(1.2, 2.2), rnd(0.6, 1.1), rnd(0.9, 1.5)), stoneDark));
      const a = rnd(0, 6.3), rr = rnd(4.6, 6.2);
      chunk.position.set(Math.cos(a) * rr, 0.4, Math.sin(a) * rr);
      chunk.rotation.set(rnd(0, 3), rnd(0, 3), 0); bt.add(chunk);
    }
    for (let i = 0; i < 8; i++) { // ring collider so the player walks around it
      const a = (i / 8) * Math.PI * 2;
      colliders.push({ x: -94 + Math.cos(a) * 4.4, z: -16 + Math.sin(a) * 4.4, r: 1.25 });
    }

    // shortcut gate in the west wall (world z 21..27): posts + sinking iron bars
    const gateG = new THREE.Group(); gateG.position.set(-38, 0, 24); scene.add(gateG);
    [-3.2, 3.2].forEach(dz => {
      const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.6, 1.3), stoneDark));
      post.position.set(0, 2.3, dz); gateG.add(post);
    });
    const sLintel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 7.8), stoneDark));
    sLintel.position.set(0, 4.75, 0); gateG.add(sLintel);
    const bars = new THREE.Group(); gateG.add(bars); shortcutGateBars = bars;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2e3238, metalness: 0.85, roughness: 0.45 });
    for (let i = 0; i < 7; i++) {
      const bar = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 6), ironMat));
      bar.position.set(0, 2.2, -2.7 + i * 0.9); bars.add(bar);
    }
    [0.9, 2.3, 3.7].forEach(y => {
      const cross = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 5.9), ironMat));
      cross.position.set(0, y, 0); bars.add(cross);
    });
    colliders.push({ x: -38, z: 20.8, r: 1.0 }, { x: -38, z: 27.2, r: 1.0 });
    [22.8, 24, 25.2].forEach(z => {
      const b = { x: -38, z, r: 1.05, gate: true };
      colliders.push(b); shortcutBlockers.push(b);
    });
  }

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
  pillar(-11, -11, 8.6); pillar(11, -11, 7.6, true); // REBUILD R4: taller pair frames the great door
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
  statue(-33, 12.5, -Math.PI / 2); // silent guardian watching the west gate — unexplained, like all good statues

  /* ---------- REBUILD R4: arena scale anchors ----------
     Midground pillars + a giant threshold make the sealed door tower over
     the little knight; an oversized key leans nearby (treasure too big to
     use — a child's scale joke that is also a story). Additive only. */
  {
    box(13, 0.22, 2.2, stoneDark, 0, 0.11, -35.2); // giant threshold steps
    box(10.5, 0.22, 1.6, stoneDark, 0, 0.33, -36.2);
    const glowTop = new THREE.MeshBasicMaterial({ color: 0xff9a3c, toneMapped: false });
    glowTop.color.multiplyScalar(1.6);
    [-4.8, 4.8].forEach(x => { // colossal door urns with ember-lit bowls
      const urn = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.65, 1.9, 12), stoneDark));
      urn.position.set(x, 0.95, -35); scene.add(urn);
      const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.28, 12), stoneDark));
      rim.position.set(x, 2.0, -35); scene.add(rim);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), glowTop);
      glow.rotation.x = -Math.PI / 2; glow.position.set(x, 2.16, -35); scene.add(glow);
      colliders.push({ x, z: -35, r: 1.15 });
    });
    const keyMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, metalness: 0.8, roughness: 0.35 });
    const key = new THREE.Group(); key.position.set(12.6, 0, -10.1); key.rotation.set(0, -0.4, 0.17);
    const bow = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.15, 10, 24), keyMat));
    bow.position.y = 3.15; key.add(bow);
    const shaft = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.7, 10), keyMat));
    shaft.position.y = 1.5; key.add(shaft);
    const collar = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.3, 10), keyMat));
    collar.position.y = 2.45; key.add(collar);
    [[0.42, 0.85], [0.34, 0.42]].forEach(([tx, ty]) => {
      const tooth = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.14), keyMat));
      tooth.position.set(tx, ty, 0); key.add(tooth);
    });
    scene.add(key);
    colliders.push({ x: 12.6, z: -10.1, r: 0.75 });
  }

  const storySteel = new THREE.MeshStandardMaterial({ color: 0x9aa6b5, roughness: 0.45, metalness: 0.75 }); // shared by both story blades

  /* ---------- the knight who came west before you (story anchor at the gate) ----------
     One anchor on the player's natural path + corroborating details: his sword
     planted upright beside him like a marker, his cape faded by the ash.
     No text explains him; the player supplies the rest. */
  {
    const g = new THREE.Group(); g.position.copy(FALLEN_POS); g.rotation.y = -Math.PI / 2 + 0.4;
    const capeMat = new THREE.MeshStandardMaterial({ color: 0x7a2a33, roughness: 0.95, side: THREE.DoubleSide });
    const torso = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.34), statueMat));
    torso.position.set(0, 0.2, 0); torso.rotation.set(Math.PI / 2 - 0.12, 0, 0.15); g.add(torso);
    const helm = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), statueMat));
    helm.position.set(0.12, 0.24, 0.62); helm.scale.y = 1.15; g.add(helm);
    const crest = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.3), capeMat));
    crest.position.set(0.12, 0.52, 0.6); crest.rotation.x = 0.5; g.add(crest);
    const armL = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.16), statueMat));
    armL.position.set(-0.72, 0.1, -0.1); armL.rotation.set(Math.PI / 2, 0, 0.9); g.add(armL);
    const armR = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.16), statueMat));
    armR.position.set(0.3, 0.09, -0.55); armR.rotation.set(Math.PI / 2 - 0.2, 0, -0.4); g.add(armR);
    const legL = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), statueMat));
    legL.position.set(-0.18, 0.12, -0.55); legL.rotation.set(Math.PI / 2, 0, 0.12); g.add(legL);
    const legR = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), statueMat));
    legR.position.set(0.2, 0.12, -0.5); legR.rotation.set(Math.PI / 2 - 0.35, 0, -0.2); g.add(legR);
    const cape = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.05, 4, 4), capeMat));
    cape.position.set(0, 0.32, -0.25); cape.rotation.set(-Math.PI / 2 + 0.25, 0, 0.2); g.add(cape);
    const blade = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.025), storySteel));
    blade.position.set(0.75, 0.62, 0.35); blade.rotation.z = 0.1; g.add(blade);
    const guard = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.06), storySteel));
    guard.position.set(0.72, 1.18, 0.35); guard.rotation.z = 0.1; g.add(guard);
    scene.add(g);
    colliders.push({ x: FALLEN_POS.x, z: FALLEN_POS.z, r: 1.0 });
  }

  /* a broken blade stuck in the ash beside the bonfire — someone rested here before */
  {
    const blade = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 0.02), storySteel));
    blade.position.set(4.7, 0.3, 25.4); blade.rotation.set(0.25, 0.4, 0.35); scene.add(blade);
    const guard = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.05), storySteel));
    guard.position.set(4.86, 0.62, 25.32); guard.rotation.set(0.25, 0.4, 0.35); scene.add(guard);
  }

  /* ---------- REBUILD slice 1: traces of play in the arena ----------
     The battlefield was built out of a room: a giant fallen pencil, lost
     marbles, a thread spool, and toppled toy blocks that became "ruins".
     Shared materials only; big pieces get colliders; paths stay clear. */
  {
    const blockMats = [0x9a4a3a, 0x4a6a8a, 0xb08a4a, 0x6a7a5a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }));
    const pencilMat = new THREE.MeshStandardMaterial({ color: 0xc79a3d, roughness: 0.55 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.85 });
    const leadMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6 });
    const eraserMat = new THREE.MeshStandardMaterial({ color: 0xc48a8a, roughness: 0.9 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xbcd2e8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 });
    const threadMat = new THREE.MeshStandardMaterial({ color: 0x8a3b34, roughness: 0.9 });

    { // a giant fallen pencil — a log bridge in a child's game, SW court
      const g = new THREE.Group(); g.position.set(-13.5, 0, 25.5); g.rotation.y = 0.7;
      const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 6.2, 6), pencilMat));
      body.rotation.z = Math.PI / 2; body.position.y = 0.18; g.add(body);
      const tip = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.85, 12), woodMat));
      tip.rotation.z = -Math.PI / 2; tip.position.set(3.5, 0.18, 0); g.add(tip);
      const point = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 8), leadMat));
      point.rotation.z = -Math.PI / 2; point.position.set(4.05, 0.18, 0); g.add(point);
      const ferrule = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.35, 12), storySteel));
      ferrule.rotation.z = Math.PI / 2; ferrule.position.set(-3.25, 0.18, 0); g.add(ferrule);
      const eraser = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.4, 12), eraserMat));
      eraser.rotation.z = Math.PI / 2; eraser.position.set(-3.6, 0.18, 0); g.add(eraser);
      scene.add(g);
      const dirx = Math.cos(0.7), dirz = -Math.sin(0.7);
      for (const t of [-2.2, 0, 2.2]) colliders.push({ x: -13.5 + dirx * t, z: 25.5 + dirz * t, r: 0.55 });
    }

    const marble = (x, z, r) => { // lost marbles, half sunk in the ash
      const m = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), marbleMat));
      m.position.set(x, r * 0.92, z); scene.add(m);
      colliders.push({ x, z, r: r + 0.15 });
    };
    marble(8.5, 17.5, 0.85); marble(-7, 19, 0.42);

    { // thread spool on its side, west court — a tower drum that fell
      const g = new THREE.Group(); g.position.set(-16.5, 0, 20.5); g.rotation.y = 0.5;
      const core = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.15, 12), woodMat));
      core.rotation.z = Math.PI / 2; core.position.y = 0.62; g.add(core);
      const thread = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.6, 14), threadMat));
      thread.rotation.z = Math.PI / 2; thread.position.y = 0.62; g.add(thread);
      for (const s of [-1, 1]) {
        const flange = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.12, 14), woodMat));
        flange.rotation.z = Math.PI / 2; flange.position.set(0.6 * s, 0.62, 0); g.add(flange);
      }
      scene.add(g);
      colliders.push({ x: -16.5, z: 20.5, r: 0.95 });
    }

    // toppled toy blocks along the walls — the ruins a child built and knocked down
    const blockSpots = [
      [-15, -30, 0], [15, -29, 1], [-18, -12, 2], [18, -14, 3], [-17, 8, 1], [17, 10, 0], [-8, 28.5, 3], [13, 24.5, 2],
    ];
    for (const [x, z, mi] of blockSpots) {
      const s = 1.1;
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), blockMats[mi]));
      b.position.set(x, s / 2, z); b.rotation.y = rnd(0, 6.3); b.rotation.z = rnd(-0.06, 0.06); scene.add(b);
      colliders.push({ x, z, r: 0.85 });
    }
    for (const [x, z] of [[-17.5, -12.5], [17.5, 9.5]]) { // two stacked: a child's tower, half fallen
      const b1 = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.15), blockMats[1]));
      b1.position.set(x, 0.58, z); b1.rotation.y = rnd(0, 6.3); scene.add(b1);
      const b2 = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), blockMats[0]));
      b2.position.set(x + 0.15, 1.65, z - 0.1); b2.rotation.set(0.1, rnd(0, 6.3), 0.22); scene.add(b2);
      colliders.push({ x, z, r: 0.9 });
    }
    const drum = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.4, 14), blockMats[2]));
    drum.position.set(16, 0.7, 20); scene.add(drum);
    colliders.push({ x: 16, z: 20, r: 0.95 });
  }

  /* ---------- REBUILD R6: boss ground — throne of stacked books ----------
     Solid dressing stands at the edges (book stacks flanking the facade);
     the open floor keeps only low debris (a fallen crown). A giant ruler
     leans on the east stack like a discarded weapon. Arena centre untouched. */
  {
    const coverMats = [0x6e2f28, 0x2f4a5e, 0x5e4a2a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
    const pagesMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb2, roughness: 0.95 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, metalness: 0.8, roughness: 0.35 });
    const bookStack = (x, z, seedFlip) => {
      let y = 0;
      for (let i = 0; i < 3; i++) {
        const h = 0.55 - i * 0.06, wdt = 3.1 - i * 0.45;
        const cover = shadowed(new THREE.Mesh(new THREE.BoxGeometry(wdt, h, 2.2 - i * 0.2), coverMats[(i + seedFlip) % 3]));
        cover.position.set(x, y + h / 2, z); cover.rotation.y = (i % 2 ? -1 : 1) * (0.05 + i * 0.045); scene.add(cover);
        const pages = shadowed(new THREE.Mesh(new THREE.BoxGeometry(wdt - 0.18, h - 0.16, 2.0 - i * 0.2), pagesMat));
        pages.position.set(x + 0.1, y + h / 2, z); pages.rotation.y = cover.rotation.y; scene.add(pages);
        y += h + 0.02;
      }
      colliders.push({ x, z, r: 1.9 });
    };
    bookStack(-10.2, -28.5, 0); bookStack(10.2, -28.5, 1);

    { // giant ruler leaning on the east stack
      const rulerMat = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.85 });
      const tickMat = new THREE.MeshStandardMaterial({ color: 0x3a332a, roughness: 0.9 });
      const g = new THREE.Group(); g.position.set(8.4, 0, -26.6); g.rotation.set(-0.2, -0.3, 0.06);
      const plank = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.6, 0.12), rulerMat));
      plank.position.y = 2.2; g.add(plank);
      for (let i = 0; i < 8; i++) {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 2 ? 0.22 : 0.36, 0.05, 0.03), tickMat);
        tick.position.set(-0.12, 0.35 + i * 0.52, 0.075); g.add(tick);
      }
      scene.add(g);
      colliders.push({ x: 8.4, z: -26.6, r: 0.7 });
    }

    { // a fallen crown in the ash — low debris, west of the boss ground
      const g = new THREE.Group(); g.position.set(-8.2, 0, -21.5); g.rotation.y = 0.7;
      const band = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 8, 20), goldMat));
      band.rotation.x = Math.PI / 2 - 0.18; band.position.y = 0.22; g.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), goldMat));
        spike.position.set(Math.cos(a) * 0.55, 0.42, Math.sin(a) * 0.55); g.add(spike);
      }
      scene.add(g);
      colliders.push({ x: -8.2, z: -21.5, r: 0.8 });
    }
  }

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
    /* Chunked instancing (large-world prep): placements are filed into grid
       cells; each non-empty cell gets its own InstancedMesh with a tight
       computed bounding sphere, so frustum culling skips whole cells and the
       map can grow huge without one always-drawn mega-pool. */
    const buildChunked = (geo, mat, placements, cell = 22, castShadow = false) => {
      const byCell = new Map();
      for (const p of placements) {
        const key = Math.floor((p.x + 80) / cell) + ':' + Math.floor((p.z + 80) / cell);
        let list = byCell.get(key);
        if (!list) byCell.set(key, list = []);
        list.push(p);
      }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      for (const list of byCell.values()) {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((p, i) => {
          e.set(p.rx || 0, p.ry || 0, p.rz || 0); q.setFromEuler(e);
          sc.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
          v.set(p.x, p.y || 0, p.z);
          m4.compose(v, q, sc);
          im.setMatrixAt(i, m4);
          if (p.color) im.setColorAt(i, p.color);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false; im.updateMatrix();
        im.castShadow = castShadow; im.receiveShadow = true;
        scene.add(im);
        volumetrics.fxObjects.push(im);
      }
    };

    const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 1), color: 0xa79a83, roughness: 1, flatShading: true });
    const rockSpots = [];
    {
      const want = mobile ? 90 : 150;
      let guard = 0;
      while (rockSpots.length < want && guard++ < 3000) {
        const x = rnd(-35, 35), z = rnd(-35, 35);
        if (Math.hypot(x, z - 24) < 4 || Math.hypot(x, z) < 3) continue;
        const s = rnd(0.25, 1.15);
        rockSpots.push({ x, z, y: 0.12 * s, rx: rnd(0, 3), ry: rnd(0, 3), rz: rnd(0, 3), sx: s, sy: s * rnd(0.45, 0.75), sz: s });
      }
    }
    buildChunked(rockGeo, rockMat, rockSpots, 22, true);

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
    const grassPalette = [0x6a7a4a, 0x77824e, 0x5c6e42, 0x77824e, 0x7d8a52, 0x8a9455, 0xa8a468]; // REBUILD R4: ash-olive, lamp-lit
    const grassSpots = [];
    {
      let guard = 0;
      while (grassSpots.length < grassCount && guard++ < grassCount * 30) {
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
        const s = rnd(0.85, 1.55);
        const col = new THREE.Color(pick(grassPalette));
        col.offsetHSL(rnd(-0.015, 0.02), rnd(-0.03, 0.03), rnd(-0.045, 0.045));
        grassSpots.push({ x, z, y: 0.01, rx: rnd(-0.12, 0.12), ry: rnd(0, Math.PI * 2), rz: rnd(-0.12, 0.12), sx: s, sy: s * rnd(0.75, 1.3), sz: s, color: col });
      }
    }
    buildChunked(clumpGeo, grassMat, grassSpots, 16, false); // blades stay out of SSAO via fxObjects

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
    const centerGeo = new THREE.BoxGeometry(0.075, 0.055, 0.075); // flower heart (dropped in chunked rewrite)
    centerGeo.translate(0, 0.36, 0);
    const flowerPlace = flowerData.map(f => ({ x: f.x, z: f.z, y: 0.01, rx: f.tilt, ry: f.ry, rz: f.tilt * 0.7, sx: f.s, sy: f.s, sz: f.s, color: f.color }));
    buildChunked(mergeGeometries(stemGeos), new THREE.MeshStandardMaterial({ color: 0x5d7f3a, roughness: 1 }), flowerPlace, 16, false);
    buildChunked(mergeGeometries(petalGeos), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), flowerPlace, 16, false);
    buildChunked(centerGeo, new THREE.MeshStandardMaterial({ color: 0xd9b85c, roughness: 0.9 }), flowerPlace, 16, false);

    /* ----- arena dressing variety: ash drifts, bramble, bones, embers, slabs -----
       Kit thinking: one geometry + one material per prop type, chunk-instanced;
       variety comes from placement, rotation, scale and tint — not unique meshes.
       Density follows the spend-time rule: hero detail at pillars/walls/roots,
       sparse in the transit court. */
    const scatterNear = (rMin, rMax, pad = 0.25) => {
      const an = pick(vegAnchors);
      const a = rnd(0, Math.PI * 2), r = rnd(rMin, rMax);
      const x = an.x + Math.cos(a) * r, z = an.z + Math.sin(a) * r;
      return clearOfProps(x, z, pad) && Math.abs(x) < 36.5 && Math.abs(z) < 36.5 ? { x, z } : null;
    };
    const scatterAny = (pad = 0.25) => {
      const x = rnd(-36, 36), z = rnd(-36, 36);
      return clearOfProps(x, z, pad) ? { x, z } : null;
    };
    const fillSpots = (want, anchorPct, rMin, rMax, pad = 0.25) => {
      const out = [];
      let guard = 0;
      while (out.length < want && guard++ < want * 24) {
        const p = Math.random() < anchorPct ? scatterNear(rMin, rMax, pad) : scatterAny(pad);
        if (p) out.push(p);
      }
      return out;
    };

    // Pale ash drifts banked against walls, pillars and rubble (Ashenfall's signature)
    const driftCols = [0xb8ab98, 0xa3967f, 0xc4b7a2, 0x9c8f78];
    const drifts = fillSpots(mobile ? 80 : 150, 0.7, 0.6, 3.4, 0.05).map(p => {
      const col = new THREE.Color(pick(driftCols));
      col.offsetHSL(0, 0, rnd(-0.03, 0.03));
      return { x: p.x, z: p.z, y: 0, ry: rnd(0, 6.3), sx: rnd(1.1, 3.4), sy: rnd(0.1, 0.22), sz: rnd(1.1, 3.0), color: col };
    });
    buildChunked(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ roughness: 1 }), drifts, 24, false);

    // Dead bramble shrubs: merged splayed cones, dark bark/olive tints
    const shrubGeos = [];
    for (let j = 0; j < 7; j++) {
      const len = rnd(0.55, 1.0);
      const cg = new THREE.ConeGeometry(0.045, len, 4);
      cg.translate(0, len / 2, 0);
      cg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0.35, 0.85), rnd(0, 6.3), 0)), new THREE.Vector3(1, 1, 1)));
      shrubGeos.push(cg);
    }
    const shrubCols = [0x4f3d28, 0x5a4630, 0x46543a, 0x3e3325];
    const shrubs = fillSpots(mobile ? 70 : 130, 0.75, 0.8, 3.2).map(p => {
      const s = rnd(0.8, 1.6);
      const col = new THREE.Color(pick(shrubCols));
      col.offsetHSL(0, 0, rnd(-0.03, 0.03));
      return { x: p.x, z: p.z, y: 0.02, ry: rnd(0, 6.3), sx: s, sy: s * rnd(0.7, 1.1), sz: s, color: col };
    });
    buildChunked(mergeGeometries(shrubGeos), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), shrubs, 22, false);

    // Bone piles of the fallen: rib arcs + skull + femurs, one merged geometry
    const boneGeos = [];
    for (let j = 0; j < 3; j++) {
      const rib = new THREE.TorusGeometry(0.3 - j * 0.02, 0.032, 5, 10, Math.PI);
      rib.rotateY(j * 0.45 - 0.45);
      rib.translate(0, 0.02, (j - 1) * 0.16);
      boneGeos.push(rib);
    }
    const skull = new THREE.SphereGeometry(0.17, 8, 6);
    skull.scale(0.9, 0.82, 1.08); skull.translate(0.34, 0.1, 0.3);
    boneGeos.push(skull);
    const femur1 = new THREE.CylinderGeometry(0.032, 0.038, 0.6, 5);
    femur1.rotateZ(Math.PI / 2.15); femur1.translate(-0.3, 0.05, 0.35);
    boneGeos.push(femur1);
    const femur2 = new THREE.CylinderGeometry(0.032, 0.038, 0.55, 5);
    femur2.rotateZ(1.9); femur2.translate(0.1, 0.05, -0.4);
    boneGeos.push(femur2);
    const bones = fillSpots(mobile ? 16 : 28, 0.55, 0.8, 3.0).map(p => {
      const s = rnd(0.8, 1.7);
      return { x: p.x, z: p.z, y: 0.02, ry: rnd(0, 6.3), sx: s, sy: s, sz: s };
    });
    buildChunked(mergeGeometries(boneGeos), new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.9 }), bones, 24, false);

    // Smoldering ember rocks in cracks (emissive pulse driven in updateFlames)
    const emberMat = new THREE.MeshStandardMaterial({ color: 0x35241c, roughness: 1, flatShading: true, emissive: 0xff5a1e, emissiveIntensity: 1.1 });
    emberMats.push(emberMat);
    const embers = [];
    for (let c = 0; c < 10; c++) {
      const an = pick(vegAnchors);
      const n = 3 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const x = an.x + rnd(-1.4, 1.4), z = an.z + rnd(-1.4, 1.4);
        if (!clearOfProps(x, z, 0.05) || Math.abs(x) > 36.5 || Math.abs(z) > 36.5) continue;
        const s = rnd(0.5, 1.5);
        embers.push({ x, z, y: 0.06 * s, rx: rnd(0, 3), ry: rnd(0, 3), sx: s, sy: s * 0.6, sz: s });
      }
    }
    buildChunked(new THREE.DodecahedronGeometry(0.16, 0), emberMat, embers, 24, false);

    // Leaning broken slabs against the pillars
    const slabs = [];
    [[-11, 13], [11, 13], [-11, 1], [11, 1], [-11, -11], [11, -11], [-17, -20], [17, -20]].forEach(([px, pz]) => {
      for (let i = 0; i < 3; i++) {
        const a = rnd(0, 6.3), r = rnd(1.25, 1.9);
        const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
        if (!clearOfProps(x, z, 0.3)) continue;
        slabs.push({ x, z, y: 0.32, rx: rnd(-1.15, -0.55), ry: rnd(0, 6.3), rz: rnd(-0.2, 0.2), sx: rnd(0.8, 1.4), sy: 1, sz: rnd(0.8, 1.3) });
      }
    });
    buildChunked(new THREE.BoxGeometry(1.7, 0.22, 1.15),
      new THREE.MeshStandardMaterial({ map: rep(TEX.wall, 1, 1), color: 0xbfae94, roughness: 0.97 }), slabs, 24, true);

    /* Animated dressing: smoke vents, arch chains, tattered banners */
    [[-14, 20], [16, 22], [-20, -8], [22, -18], [-9, -24], [12, 6]].forEach(([x, z]) => {
      const mat = new THREE.SpriteMaterial({ map: TEX.smokePuff, color: 0xa08b76, transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, 0.4, z);
      sp.scale.set(1.6, 1.6, 1);
      sp.renderOrder = 3;
      scene.add(sp);
      smokeVents.push({ sp, t: Math.random(), speed: rnd(0.12, 0.22) });
      volumetrics.fxObjects.push(sp);
    });
    const chainMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.5 });
    const chainGeo = new THREE.CylinderGeometry(0.028, 0.028, 2.7, 5);
    chainGeo.translate(0, -1.35, 0);
    const hookGeo = new THREE.TorusGeometry(0.16, 0.035, 5, 8, Math.PI * 1.3);
    hookGeo.translate(0, -2.78, 0);
    const chainFull = mergeGeometries([chainGeo, hookGeo]);
    [[-19, 13.4], [-19, 10.6], [19, -4.7], [19, -7.3], [-19, -16.7], [-19, -19.3]].forEach(([x, z]) => {
      const ch = new THREE.Mesh(chainFull, chainMat);
      ch.position.set(x, 5.25, z);
      ch.castShadow = true;
      scene.add(ch);
      swingChains.push({ mesh: ch, phase: rnd(0, 6.3) });
    });
    const banner = (x, y, z, ry) => {
      const grp = new THREE.Group();
      grp.position.set(x, y, z); grp.rotation.y = ry;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), chainMat);
      pole.rotation.z = Math.PI / 2;
      pole.castShadow = true;
      grp.add(pole);
      const geo = new THREE.PlaneGeometry(0.95, 2.3, 4, 8);
      geo.translate(0, -1.15, 0);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: TEX.cloth, color: 0x8a2432, roughness: 0.92, side: THREE.DoubleSide }));
      mesh.castShadow = true;
      grp.add(mesh);
      scene.add(grp);
      banners.push({ mesh, base: geo.attributes.position.array.slice(), phase: rnd(0, 6.3) });
      volumetrics.fxObjects.push(mesh);
    };
    banner(-7.5, 9.2, -36.1, 0); banner(7.5, 9.2, -36.1, 0);
    banner(-19, 5.1, 12, Math.PI / 2); banner(19, 5.1, -6, Math.PI / 2);

    /* ----- Ashen Fields dressing (Zone 2): burial drifts, dead trees, ruins ----- */
    tree(-52, -18, 1.25); tree(-64, 10, 1.1); tree(-78, -26, 1.35);
    tree(-90, 8, 1.0); tree(-58, 20, 0.9); tree(-102, -6, 1.2);
    pillar(-60, -26, 5.0, true); pillar(-74, 16, 6.0); pillar(-88, -30, 4.4, true); pillar(-48, -32, 5.4, true);
    const fieldSpot = (pad = 0.3) => {
      for (let t = 0; t < 24; t++) {
        const x = rnd(-108, -41), z = rnd(-39, 25);
        if (clearOfProps(x, z, pad)) return { x, z };
      }
      return null;
    };
    const fieldFill = (want, pad = 0.3) => {
      const out = []; let guard = 0;
      while (out.length < want && guard++ < want * 20) { const p = fieldSpot(pad); if (p) out.push(p); }
      return out;
    };
    const fDrifts = fieldFill(mobile ? 90 : 150, 0.05).map(p => {
      const col = new THREE.Color(pick(driftCols)); col.offsetHSL(0, 0, rnd(-0.03, 0.03));
      return { x: p.x, z: p.z, y: 0, ry: rnd(0, 6.3), sx: rnd(1.4, 4.2), sy: rnd(0.14, 0.3), sz: rnd(1.4, 3.6), color: col };
    });
    buildChunked(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ roughness: 1 }), fDrifts, 24, false);
    const fShrubs = fieldFill(mobile ? 60 : 110).map(p => {
      const s = rnd(0.8, 1.6);
      const col = new THREE.Color(pick(shrubCols)); col.offsetHSL(0, 0, rnd(-0.03, 0.03));
      return { x: p.x, z: p.z, y: 0.02, ry: rnd(0, 6.3), sx: s, sy: s * rnd(0.7, 1.1), sz: s, color: col };
    });
    buildChunked(mergeGeometries(shrubGeos), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), fShrubs, 22, false);
    const fRocks = fieldFill(mobile ? 50 : 85).map(p => {
      const s = rnd(0.3, 1.3);
      return { x: p.x, z: p.z, y: 0.12 * s, rx: rnd(0, 3), ry: rnd(0, 3), rz: rnd(0, 3), sx: s, sy: s * rnd(0.45, 0.75), sz: s };
    });
    buildChunked(rockGeo, rockMat, fRocks, 22, true);
    const fBones = fieldFill(mobile ? 12 : 20).map(p => {
      const s = rnd(0.8, 1.7);
      return { x: p.x, z: p.z, y: 0.02, ry: rnd(0, 6.3), sx: s, sy: s, sz: s };
    });
    buildChunked(mergeGeometries(boneGeos), new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.9 }), fBones, 24, false);
    const fEmbers = [];
    [[-88, -20], [-62, -6], [-76, 14], [-50, -28]].forEach(([cx, cz]) => {
      for (let i = 0; i < 6; i++) {
        const x = cx + rnd(-2.4, 2.4), z = cz + rnd(-2.4, 2.4);
        if (!clearOfProps(x, z, 0.05)) continue;
        const s = rnd(0.5, 1.5);
        fEmbers.push({ x, z, y: 0.06 * s, rx: rnd(0, 3), ry: rnd(0, 3), sx: s, sy: s * 0.6, sz: s });
      }
    });
    buildChunked(new THREE.DodecahedronGeometry(0.16, 0), emberMat, fEmbers, 24, false);

    /* ----- REBUILD R5: the fields as played wasteland -----
       Giant crayons lost in the ash; a row of standing books (spines out)
       dresses the west/north edges — the edge of the play battlefield.
       Routes, spawns and the shortcut are untouched. */
    {
      const crayonCols = [0xa84a3c, 0x4a6a9a, 0xc79a3d];
      const crayonMats = crayonCols.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
      const crayonBand = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.8 });
      const crayon = (x, z, ry, mi) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
        const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 4.6, 6), crayonMats[mi]));
        body.rotation.z = Math.PI / 2; body.position.y = 0.35; g.add(body);
        const band = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 1.3, 6), crayonBand));
        band.rotation.z = Math.PI / 2; band.position.set(-0.6, 0.35, 0); g.add(band);
        const tip = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.3, 12), crayonMats[mi]));
        tip.rotation.z = -Math.PI / 2; tip.position.set(2.9, 0.35, 0); g.add(tip);
        scene.add(g);
        const dx = Math.cos(ry), dz = -Math.sin(ry);
        for (const t of [-1.8, 0, 1.8]) colliders.push({ x: x + dx * t, z: z + dz * t, r: 0.6 });
      };
      crayon(-54, -20, 0.5, 0); crayon(-72, 22, -0.9, 1); crayon(-96, 6, 1.8, 2);

      const bookMats = [0x7a4a3a, 0x4a5a6e, 0x6e5a3a, 0x55604a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
      const book = (x, z, ry, mi) => {
        const h = rnd(3.1, 4.5);
        const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rnd(0.9, 1.4), h, 2.3), bookMats[mi]));
        b.position.set(x, h / 2, z); b.rotation.y = ry + rnd(-0.05, 0.05); b.rotation.z = rnd(-0.035, 0.035);
        scene.add(b);
        colliders.push({ x, z, r: 1.05 });
      };
      let bi = 0;
      for (let z = -37; z <= 23; z += 5.4) book(-109.3, z, Math.PI / 2, (bi++) % 4); // west shelf edge
      for (let x = -102; x <= -58; x += 8.5) book(x, -39.3, 0, (bi++) % 4);          // north edge, sparse
    }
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
      c.obj.position.x += c.speed * dt;
      if (c.obj.position.x > 260) c.obj.position.x = -260;
    }
    skyTimeU.value = time;
    for (const m of emberMats) m.emissiveIntensity = 1.0 + Math.sin(time * 2.3) * 0.35 + Math.sin(time * 5.7) * 0.12;
    for (const v of smokeVents) {
      v.t = (v.t + dt * v.speed) % 1;
      v.sp.position.y = 0.4 + v.t * 3.4;
      const s = 1.5 + v.t * 3.6;
      v.sp.scale.set(s, s, 1);
      v.sp.material.opacity = Math.sin(v.t * Math.PI) * 0.16;
    }
    for (const ch of swingChains) {
      ch.mesh.rotation.x = Math.sin(time * 0.9 + ch.phase) * 0.07;
      ch.mesh.rotation.z = Math.cos(time * 0.7 + ch.phase * 1.3) * 0.05;
    }
    for (const b of banners) {
      const pos = b.mesh.geometry.attributes.position;
      const base = b.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        const row = Math.min(1, Math.max(0, -by / 2.3));
        pos.setZ(i, Math.sin(time * 2.2 + b.phase + row * 4.2 + bx * 2.0) * 0.14 * row * row);
      }
      pos.needsUpdate = true;
      b.mesh.geometry.computeVertexNormals();
    }
    if (gateOpen && gateY > -3.4 && shortcutGateBars) {
      gateY = Math.max(-3.4, gateY - dt * 2.0);
      shortcutGateBars.position.y = gateY;
    }
    grassUniform.value = time;
    volumetrics.update(dt, time);
  }

  return { colliders, shortcutBlockers, openGate, flames, moonLight, updateAsh, updateFlames, fxObjects: volumetrics.fxObjects, setFogDetail: volumetrics.setFogDetail, ash };
}
