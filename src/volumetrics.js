import * as THREE from 'three';
import { TEX, rep } from './textures.js';
import { makeBlobTexture } from './fx.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// Professional atmosphere kit: layered volumetric fog sheets (animated FBM noise),
// ground-mist sprites, bonfire smoke column, moonlight god-ray shafts with
// streaked shader cones, drifting dust motes, wet reflective puddles and
// static contact blob shadows. All transparent FX is registered in fxObjects
// so the SSAO prepass can hide it.
export function buildVolumetrics(scene, { moonDir, mobile = false } = {}) {
  const fxObjects = [];
  const blobTex = makeBlobTexture();

  /* ---------- static contact blob shadows ---------- */
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  blobGeo.rotateX(-Math.PI / 2);
  let blobIdx = 0;
  function addBlob(x, z, scale, opacity) {
    const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({
      map: blobTex, transparent: true, opacity, depthWrite: false,
    }));
    m.position.set(x, 0.024 + (blobIdx++) * 0.0008, z);
    m.scale.set(scale, 1, scale);
    m.renderOrder = 1;
    scene.add(m);
  }
  const pillarSpots = [[-11, 13], [11, 13], [-11, 1], [11, 1], [-11, -11], [11, -11], [-17, -20], [17, -20]];
  pillarSpots.forEach(([x, z]) => addBlob(x, z, 3.9, 0.52));
  addBlob(-6.5, -25, 3.3, 0.55); addBlob(6.5, -25, 3.3, 0.55); // statues
  addBlob(-21, 24, 3.1, 0.5); addBlob(20, 20, 2.7, 0.5); addBlob(-24, -3, 3.6, 0.5);
  addBlob(24, -14, 3.0, 0.5); addBlob(-15, -27, 2.6, 0.5); addBlob(15, 28, 3.3, 0.5); addBlob(26, 4, 2.3, 0.5);
  [[-8, 9], [8, 9], [-8, -9], [8, -9], [-13, -21], [13, -21]].forEach(([x, z]) => addBlob(x, z, 2.1, 0.45));
  addBlob(2.7, 23.5, 3.6, 0.5); // bonfire
  addBlob(-3.8, 25.3, 2.4, 0.45); // barrel cluster
  addBlob(5.1, 26.4, 2.6, 0.45); // crates

  /* ---------- wet stone puddles ----------
     Painted irregular alpha blobs (soft damp halo, streaked interior) on a
     dark, fairly rough material with almost no environment reflection.
     The previous flat-shaded discs read as white plastic sheets under the
     moon; these read as water-darkened stone with a faint sheen. */
  {
    function makePuddleTexture(seed) {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d');
      const blobPath = r => {
        g.beginPath();
        const n = 30;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2;
          const wob = 1 + Math.sin(a * 3 + seed * 7.1) * 0.17 + Math.sin(a * 5 + seed * 13.7) * 0.1 + Math.sin(a * 9 + seed * 3.3) * 0.05;
          const x = 128 + Math.cos(a) * r * wob, y = 128 + Math.sin(a) * r * 0.82 * wob;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
      };
      g.clearRect(0, 0, 256, 256);
      // soft halo that fades into the stone
      blobPath(124);
      g.save(); g.clip();
      const grad = g.createRadialGradient(128, 128, 10, 128, 128, 126);
      grad.addColorStop(0, 'rgba(17,23,33,0.96)');
      grad.addColorStop(0.55, 'rgba(13,18,27,0.9)');
      grad.addColorStop(0.85, 'rgba(10,14,22,0.45)');
      grad.addColorStop(1, 'rgba(10,14,22,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      // darker core
      blobPath(88);
      g.fillStyle = 'rgba(6,9,15,0.4)';
      g.fill();
      // faint light streaks + grit inside the water
      for (let i = 0; i < 26; i++) {
        const x = rnd(30, 226), y = rnd(30, 226), len = rnd(8, 42);
        g.strokeStyle = `rgba(165,185,215,${rnd(0.03, 0.09)})`;
        g.lineWidth = rnd(0.6, 2);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + rnd(-4, 4)); g.stroke();
      }
      for (let i = 0; i < 500; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(180,195,220,0.05)';
        g.fillRect(rnd(14, 242), rnd(14, 242), rnd(0.6, 2.2), rnd(0.6, 2.2));
      }
      g.restore();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    }
    const puddleMats = [1, 2, 3].map(seed => {
      const tex = makePuddleTexture(seed);
      return new THREE.MeshStandardMaterial({
        map: tex, transparent: true, roughness: 0.52, metalness: 0.0, envMapIntensity: 0.04,
        bumpMap: tex, bumpScale: 0.05, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
    });
    const pg = new THREE.CircleGeometry(1, 40);
    pg.rotateX(-Math.PI / 2);
    const spots = [
      [-5, 4, 2.6, 1.7], [6, -3, 3.4, 2.2], [-3, -14, 2.2, 1.5], [9, 14, 2.8, 1.9],
      [-12, 18, 2.0, 1.3], [4, 22, 1.8, 1.2], [14, -18, 2.4, 1.6], [-16, -8, 3.0, 2.0],
      [-8, -22, 2.2, 1.4], [16, 6, 1.9, 1.3],
    ];
    spots.forEach(([x, z, sx, sz], i) => {
      const p = new THREE.Mesh(pg, puddleMats[i % 3]);
      p.position.set(x, 0.021 + i * 0.0007, z);
      p.scale.set(sx, 1, sz);
      p.rotation.y = rnd(0, 3);
      p.receiveShadow = true;
      p.renderOrder = 1;
      scene.add(p);
    });
  }

  /* ---------- layered volumetric fog sheets ---------- */
  const fogSheets = [];
  {
    const geo = new THREE.PlaneGeometry(160, 160);
    geo.rotateX(-Math.PI / 2);
    const layers = [
      { y: 0.45, opacity: 0.15, seed: 1.7 },
      { y: 1.05, opacity: 0.11, seed: 4.2 },
      { y: 1.85, opacity: 0.075, seed: 8.9 },
      { y: 2.9, opacity: 0.05, seed: 13.1 },
    ];
    for (const L of layers) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: L.opacity },
          uSeed: { value: L.seed },
          uColor: { value: new THREE.Color(0x7d90b4) },
        },
        vertexShader: /* glsl */`
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uTime, uOpacity, uSeed;
          uniform vec3 uColor;
          varying vec3 vWorld;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                       mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
          }
          float fbm(vec2 p) {
            float v = 0.0, a = 0.5;
            for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
            return v;
          }
          void main() {
            vec2 p = vWorld.xz * 0.045 + vec2(uTime * 0.014, uTime * 0.006) + uSeed * 17.0;
            float n = fbm(p);
            float n2 = fbm(p * 2.7 - vec2(uTime * 0.02, 0.0) + uSeed * 31.0);
            float density = smoothstep(0.42, 0.78, n * 0.72 + n2 * 0.38);
            float radial = 1.0 - smoothstep(26.0, 58.0, length(vWorld.xz));
            float camDist = length(vWorld - cameraPosition);
            float nearFade = smoothstep(2.5, 10.0, camDist);
            float a = density * radial * nearFade * uOpacity;
            gl_FragColor = vec4(uColor, a);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = L.y;
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      scene.add(mesh);
      fogSheets.push(mesh);
      fxObjects.push(mesh);
    }
  }

  /* ---------- ground mist sprites ---------- */
  const mists = [];
  for (let i = 0; i < (mobile ? 18 : 26); i++) {
    const m = new THREE.SpriteMaterial({
      map: TEX.smoke, color: 0x8296b8, transparent: true,
      opacity: rnd(0.05, 0.09), depthWrite: false, rotation: rnd(0, 6.28),
    });
    const sp = new THREE.Sprite(m);
    sp.position.set(rnd(-38, 38), rnd(0.5, 1.4), rnd(-38, 38));
    const sc = rnd(9, 18);
    sp.scale.set(sc, sc * 0.42, 1);
    sp.renderOrder = 4;
    scene.add(sp);
    fxObjects.push(sp);
    mists.push({ sp, drift: rnd(0.25, 0.6), rot: rnd(-0.02, 0.02), baseY: sp.position.y, phase: rnd(0, 6.3) });
  }

  /* ---------- bonfire smoke column ---------- */
  const smokes = [];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.SpriteMaterial({
      map: TEX.smoke, color: 0x7d8593, transparent: true, opacity: 0, depthWrite: false,
    });
    const sp = new THREE.Sprite(m);
    sp.renderOrder = 4;
    scene.add(sp);
    fxObjects.push(sp);
    smokes.push({ sp, phase: i / 9, drift: rnd(0.7, 1.15) });
  }

  /* ---------- dust motes ---------- */
  const MOTE_N = mobile ? 140 : 260;
  const motePos = new Float32Array(MOTE_N * 3);
  const moteSeed = new Float32Array(MOTE_N);
  for (let i = 0; i < MOTE_N; i++) {
    motePos[i * 3] = rnd(-38, 38);
    motePos[i * 3 + 1] = rnd(0.2, 7);
    motePos[i * 3 + 2] = rnd(-38, 38);
    moteSeed[i] = Math.random();
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    map: TEX.glow, color: 0xcfdaf5, size: 0.055, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  motes.frustumCulled = false;
  motes.renderOrder = 5;
  scene.add(motes);
  fxObjects.push(motes);

  /* ---------- moonlight god-ray shafts ---------- */
  const shaftMats = [];
  function makeShaft(from, len, radius, intensity, tint) {
    const geo = new THREE.ConeGeometry(radius, len, 20, 1, true);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, fog: false,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: intensity },
        uColor: { value: new THREE.Color(tint) },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewW = cameraPosition - wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime, uIntensity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewW;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float fres = abs(dot(normalize(vNormalW), normalize(vViewW)));
          float body = pow(fres, 1.6);
          float ends = smoothstep(0.02, 0.25, vUv.y) * (1.0 - smoothstep(0.65, 0.98, vUv.y));
          float streaks = 0.7 + 0.55 * noise(vec2(vUv.x * 9.0, vUv.y * 2.2 - uTime * 0.05));
          float a = body * ends * streaks * uIntensity;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const dir = moonDir.clone().negate(); // direction moonlight travels
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), moonDir); // cone apex back toward the moon
    mesh.position.copy(from).addScaledVector(dir, len / 2);
    mesh.renderOrder = 3;
    scene.add(mesh);
    fxObjects.push(mesh);
    shaftMats.push(mat);
    return mesh;
  }
  makeShaft(new THREE.Vector3(0, 13, -36), 30, 4.6, 0.14, 0xaac4f2);   // rose window
  makeShaft(new THREE.Vector3(-11, 10, -36), 24, 3.0, 0.09, 0x9db4e8);  // west window
  makeShaft(new THREE.Vector3(11, 10, -36), 24, 3.0, 0.1, 0x9db4e8);   // east window

  /* ---------- per-frame update ---------- */
  function update(dt, time) {
    for (const s of fogSheets) s.material.uniforms.uTime.value = time;
    for (const m of shaftMats) m.uniforms.uTime.value = time;

    for (const m of mists) {
      m.sp.position.x += m.drift * dt;
      if (m.sp.position.x > 42) m.sp.position.x = -42;
      m.sp.position.y = m.baseY + Math.sin(time * 0.24 + m.phase) * 0.22;
      m.sp.material.rotation += m.rot * dt;
    }

    for (const s of smokes) {
      const cyc = (time * 0.085 * s.drift + s.phase) % 1;
      s.sp.position.set(
        2.7 + cyc * 3.4 + Math.sin(time * 0.7 + s.phase * 20) * 0.25 * cyc,
        0.9 + cyc * 4.4,
        23.5 + cyc * 1.3
      );
      const sc = 1.2 + cyc * 3.8;
      s.sp.scale.set(sc, sc, 1);
      s.sp.material.opacity = 0.17 * Math.sin(cyc * Math.PI);
      s.sp.material.rotation += dt * 0.06;
    }

    const p = moteGeo.attributes.position.array;
    for (let i = 0; i < MOTE_N; i++) {
      const j = i * 3, sd = moteSeed[i];
      p[j + 1] -= (0.06 + sd * 0.12) * dt;
      p[j] += (0.14 + Math.sin(time * 0.4 + sd * 25) * 0.12) * dt;
      p[j + 2] += Math.cos(time * 0.3 + sd * 31) * 0.1 * dt;
      if (p[j + 1] < 0.1) p[j + 1] = 7;
      if (p[j] > 40) p[j] = -40;
      if (p[j + 2] > 40) p[j + 2] = -40; else if (p[j + 2] < -40) p[j + 2] = 40;
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  function setFogDetail(low) {
    fogSheets.forEach((s, i) => { s.visible = low ? i < 2 : true; });
  }

  return { fxObjects, update, setFogDetail };
}
