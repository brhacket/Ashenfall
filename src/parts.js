// ============================================================================
//  PARTS KIT — tiny hand-made components assembled into bigger assets.
//  Instead of one complex mesh per object, every asset here is built from
//  many small separate pieces (planks, slats, battens, nails, stone courses,
//  leaf tufts...) grouped together. Individually simple, collectively rich.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- Rich procedural PBR material factory ----
// Every material gets an albedo map PLUS derived normal / roughness /
// metalness maps painted alongside it, so light rakes across fibers,
// grain, rust and mortar instead of sliding off flat color.
export function heightToNormalTexture(heightCanvas, strength = 2.2) {
  const w = heightCanvas.width, h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const H = (x, y) => { x = ((x % w) + w) % w; y = ((y % h) + h) % h; return src[(y * w + x) * 4] / 255; };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = inv * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function mkCanvas(w = 256, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}
function wrapTex(canvas, srgb = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Wood: long wavy grain, knots, edge darkening. Returns {map, normalMap}.
function makeWoodMaps(base) {
  const c = mkCanvas(), ctx = c.getContext('2d');
  const hc = mkCanvas(), hx = hc.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 52; i++) {
    const x0 = Math.random() * 256;
    const dark = Math.random() > 0.45;
    const draw = (gctx, style, lw, off) => {
      gctx.strokeStyle = style; gctx.lineWidth = lw;
      gctx.beginPath();
      let x = x0 + off;
      gctx.moveTo(x, -6);
      for (let y = 0; y <= 256; y += 32) { x += (Math.random() - 0.5) * 7; gctx.lineTo(x, y); }
      gctx.stroke();
    };
    draw(ctx, dark ? 'rgba(38,24,12,0.22)' : 'rgba(255,236,200,0.13)', 1 + Math.random() * 1.6, 0);
    draw(hx, dark ? 'rgba(40,40,40,0.5)' : 'rgba(210,210,210,0.35)', 1.4, dark ? 1 : -1);
  }
  for (let i = 0; i < 5; i++) {
    const kx = Math.random() * 256, ky = Math.random() * 256;
    for (let r = 9; r > 1; r -= 2) {
      ctx.strokeStyle = 'rgba(40,26,14,0.4)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(kx, ky, r * 0.7, r, 0.2, 0, Math.PI * 2); ctx.stroke();
    }
    hx.fillStyle = 'rgba(50,50,50,0.6)';
    hx.beginPath(); hx.ellipse(kx, ky, 4, 7, 0.2, 0, Math.PI * 2); hx.fill();
  }
  // edge wear / AO vignette so box faces don't look printed-flat
  const vg = ctx.createLinearGradient(0, 0, 256, 0);
  vg.addColorStop(0, 'rgba(30,20,10,0.28)'); vg.addColorStop(0.12, 'rgba(30,20,10,0)');
  vg.addColorStop(0.88, 'rgba(30,20,10,0)'); vg.addColorStop(1, 'rgba(30,20,10,0.28)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, 256, 256);
  return { map: wrapTex(c, true), normalMap: heightToNormalTexture(hc, 1.6) };
}

// Rusty corrugated metal: flute stripes + rust bloom clusters + drip streaks
// + bright scratches. Returns albedo / normal / roughness / metalness.
function makeRustMaps() {
  const c = mkCanvas(), ctx = c.getContext('2d');
  const hc = mkCanvas(), hx = hc.getContext('2d');
  const rc = mkCanvas(), rx = rc.getContext('2d');
  const mc = mkCanvas(), mx = mc.getContext('2d');
  ctx.fillStyle = '#7d6c5e'; ctx.fillRect(0, 0, 256, 256);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, 256, 256);
  rx.fillStyle = '#a8a8a8'; rx.fillRect(0, 0, 256, 256);
  mx.fillStyle = '#222222'; mx.fillRect(0, 0, 256, 256);
  // corrugation flutes (vertical light/shade bands on color + height)
  for (let x = 0; x < 256; x += 18) {
    const g = ctx.createLinearGradient(x, 0, x + 18, 0);
    g.addColorStop(0, 'rgba(255,240,215,0.20)'); g.addColorStop(0.5, 'rgba(255,240,215,0.02)'); g.addColorStop(1, 'rgba(24,16,10,0.26)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 18, 256);
    const hg = hx.createLinearGradient(x, 0, x + 18, 0);
    hg.addColorStop(0, 'rgba(235,235,235,0.5)'); hg.addColorStop(0.5, 'rgba(128,128,128,0.1)'); hg.addColorStop(1, 'rgba(30,30,30,0.5)');
    hx.fillStyle = hg; hx.fillRect(x, 0, 18, 256);
  }
  // exposed bright metal patches (smooth + metallic)
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 14 + Math.random() * 40;
    for (const [gctx, style] of [[ctx, 'rgba(168,160,150,0.55)'], [rx, 'rgba(90,90,90,0.7)'], [mx, 'rgba(220,220,220,0.9)']]) {
      const g = gctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, style); g.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = g;
      gctx.beginPath(); gctx.arc(x, y, r, 0, Math.PI * 2); gctx.fill();
    }
  }
  // rust bloom clusters: speckled orange-brown (rough + non-metal)
  for (let i = 0; i < 30; i++) {
    const cx0 = Math.random() * 256, cy0 = Math.random() * 256, cr = 8 + Math.random() * 30;
    for (let k = 0; k < 46; k++) {
      const a = Math.random() * Math.PI * 2, d = Math.random() * cr;
      const x = cx0 + Math.cos(a) * d, y = cy0 + Math.sin(a) * d;
      ctx.fillStyle = ['rgba(168,95,48,0.5)', 'rgba(138,74,38,0.5)', 'rgba(192,122,68,0.45)'][(Math.random() * 3) | 0];
      ctx.beginPath(); ctx.arc(x, y, 1 + Math.random() * 3.2, 0, Math.PI * 2); ctx.fill();
      rx.fillStyle = 'rgba(240,240,240,0.5)';
      rx.beginPath(); rx.arc(x, y, 1.6, 0, Math.PI * 2); rx.fill();
      hx.fillStyle = 'rgba(185,185,185,0.5)';
      hx.beginPath(); hx.arc(x, y, 1.6, 0, Math.PI * 2); hx.fill();
    }
  }
  // drip streaks + bright scratches
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * 256, y0 = Math.random() * 140, len = 40 + Math.random() * 110;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, 'rgba(130,70,38,0.4)'); g.addColorStop(1, 'rgba(130,70,38,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y0, 2.5 + Math.random() * 3, len);
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * Math.PI, l = 12 + Math.random() * 40;
    ctx.strokeStyle = 'rgba(215,205,190,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    mx.strokeStyle = 'rgba(230,230,230,0.7)'; mx.lineWidth = 1.2;
    mx.beginPath(); mx.moveTo(x, y); mx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); mx.stroke();
  }
  return { map: wrapTex(c, true), normalMap: heightToNormalTexture(hc, 2.4), roughnessMap: wrapTex(rc), metalnessMap: wrapTex(mc) };
}

// Worn paint over metal: color coat with scratches and rust peeking through.
function makePaintMaps(baseCol) {
  const c = mkCanvas(), ctx = c.getContext('2d');
  const hc = mkCanvas(), hx = hc.getContext('2d');
  ctx.fillStyle = baseCol; ctx.fillRect(0, 0, 256, 256);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, 256, 256);
  // tonal patches
  for (let i = 0; i < 24; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 16 + Math.random() * 55;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(20,16,10,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // worn chips revealing rust/dark metal
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 2 + Math.random() * 9;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(138,74,38,0.75)' : 'rgba(58,50,44,0.8)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    hx.fillStyle = 'rgba(52,52,52,0.7)';
    hx.beginPath(); hx.arc(x, y, r, 0, Math.PI * 2); hx.fill();
  }
  // scratches
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * Math.PI, l = 10 + Math.random() * 46;
    ctx.strokeStyle = 'rgba(60,48,38,0.6)'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    hx.strokeStyle = 'rgba(48,48,48,0.8)'; hx.lineWidth = 1.3;
    hx.beginPath(); hx.moveTo(x, y); hx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); hx.stroke();
  }
  // grime at the bottom edge, worn light at the top
  const bg = ctx.createLinearGradient(0, 170, 0, 256);
  bg.addColorStop(0, 'rgba(24,18,10,0)'); bg.addColorStop(1, 'rgba(24,18,10,0.4)');
  ctx.fillStyle = bg; ctx.fillRect(0, 170, 256, 86);
  return { map: wrapTex(c, true), normalMap: heightToNormalTexture(hc, 1.8) };
}

// Stone blocks with mortar joints, speckle and cracks.
function makeStoneMaps() {
  const c = mkCanvas(), ctx = c.getContext('2d');
  const hc = mkCanvas(), hx = hc.getContext('2d');
  ctx.fillStyle = '#4a443c'; ctx.fillRect(0, 0, 256, 256);
  hx.fillStyle = '#2e2e2e'; hx.fillRect(0, 0, 256, 256);
  const shades = ['#a49c90', '#989084', '#b0a898', '#8f887c', '#aaA294'.toLowerCase()];
  const rowH = 42;
  for (let row = 0; row < 6; row++) {
    let x = row % 2 ? -30 : 0;
    while (x < 256) {
      const bw = 52 + Math.random() * 40;
      const y = row * rowH + 3;
      ctx.fillStyle = shades[(Math.random() * shades.length) | 0];
      ctx.beginPath(); ctx.roundRect(x + 3, y, bw - 6, rowH - 7, 7); ctx.fill();
      hx.fillStyle = '#b4b4b4';
      hx.beginPath(); hx.roundRect(x + 3, y, bw - 6, rowH - 7, 7); hx.fill();
      // top-left bevel highlight on the block
      ctx.fillStyle = 'rgba(255,250,238,0.16)';
      ctx.fillRect(x + 6, y + 2, bw - 12, 4);
      x += bw;
    }
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(30,26,20,0.18)' : 'rgba(255,250,238,0.14)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  for (let i = 0; i < 14; i++) {
    let x = Math.random() * 256, y = Math.random() * 256;
    ctx.strokeStyle = 'rgba(36,30,24,0.55)'; ctx.lineWidth = 1.4;
    hx.strokeStyle = 'rgba(40,40,40,0.8)'; hx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y); hx.beginPath(); hx.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 26; y += Math.random() * 16; ctx.lineTo(x, y); hx.lineTo(x, y); }
    ctx.stroke(); hx.stroke();
  }
  return { map: wrapTex(c, true), normalMap: heightToNormalTexture(hc, 2.6) };
}

const woodDarkMaps = makeWoodMaps('#6e5138');
const woodMidMaps = makeWoodMaps('#8a6a48');
const woodLightMaps = makeWoodMaps('#a3825c');
const rustMaps = makeRustMaps();
const stoneMaps = makeStoneMaps();

export const partMats = {
  darkWood: new THREE.MeshStandardMaterial({ ...woodDarkMaps, roughness: 0.92 }),
  midWood: new THREE.MeshStandardMaterial({ ...woodMidMaps, roughness: 0.92 }),
  lightWood: new THREE.MeshStandardMaterial({ ...woodLightMaps, roughness: 0.9 }),
  rust: new THREE.MeshStandardMaterial({ ...rustMaps, roughness: 1, metalness: 1 }),
  teal: new THREE.MeshStandardMaterial({ ...makePaintMaps('#5f7a72'), roughness: 0.75, metalness: 0.25 }),
  cream: new THREE.MeshStandardMaterial({ ...makePaintMaps('#d9c9a4'), roughness: 0.85, metalness: 0.1 }),
  iron: new THREE.MeshStandardMaterial({ map: rustMaps.map, normalMap: rustMaps.normalMap, color: 0x6a6660, roughness: 0.55, metalness: 0.85 }),
  stone: new THREE.MeshStandardMaterial({ ...stoneMaps, color: 0xcac2b2, roughness: 1 }),
  stoneDark: new THREE.MeshStandardMaterial({ ...stoneMaps, color: 0x9a9488, roughness: 1 })
};

// One part: a box dropped into a parent group. Origin-center placement,
// facing +z by default; rotate via rx/ry/rz.
export function partBox(parent, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function partCyl(parent, rTop, rBot, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// A tiny nail/rivet head facing +z.
export function nailHead(parent, x, y, z, mat = partMats.iron) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.035, 6), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Vertical plank wall relief: separate planks with hairline gaps (whatever is
// behind shows through as shadow gaps). Local space: wall centered on origin.
export function plankWall(parent, w, h, { planks = 8, z = 0.045, depth = 0.07 } = {}) {
  const mats = [partMats.midWood, partMats.darkWood, partMats.lightWood, partMats.midWood];
  const pw = w / planks;
  for (let i = 0; i < planks; i++) {
    const x = -w / 2 + pw * (i + 0.5);
    const j = (Math.random() - 0.5) * 0.03;
    partBox(parent, pw - 0.035, h - Math.abs(j) * 2, depth, mats[i % mats.length],
      x + j * 0.4, j, z, 0, 0, (Math.random() - 0.5) * 0.012);
  }
}

// Window assembly: dark/lit backing, frame, sill, blind slats, muntin cross,
// optional plank shutters swung slightly open. Faces +z, origin at center.
export function windowUnit(parent, w, h, { lit = false, shutters = true } = {}) {
  const g = new THREE.Group();
  parent.add(g);
  const backMat = lit
    ? new THREE.MeshStandardMaterial({ color: 0x33200e, emissive: 0xffb85c, emissiveIntensity: 0.85, roughness: 0.7 })
    : new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.9 });
  partBox(g, w, h, 0.05, backMat, 0, 0, 0, 0, 0, 0, false);
  const fw = Math.max(0.07, w * 0.11);
  // frame
  partBox(g, fw, h + fw, 0.1, partMats.darkWood, -w / 2 - fw / 2, 0, 0.05);
  partBox(g, fw, h + fw, 0.1, partMats.darkWood, w / 2 + fw / 2, 0, 0.05);
  partBox(g, w + fw * 2, fw, 0.1, partMats.darkWood, 0, h / 2 + fw / 2, 0.05);
  partBox(g, w + fw * 2, fw, 0.1, partMats.darkWood, 0, -h / 2 - fw / 2, 0.05);
  // sill jutting out
  partBox(g, w + fw * 2.4, h * 0.09, 0.22, partMats.midWood, 0, -h / 2 - fw - h * 0.03, 0.09);
  // muntin cross
  partBox(g, w * 0.07, h, 0.06, partMats.darkWood, 0, 0, 0.06, 0, 0, 0, false);
  partBox(g, w, h * 0.07, 0.06, partMats.darkWood, 0, 0, 0.06, 0, 0, 0, false);
  // blind slats, angled
  for (let i = 0; i < 4; i++) {
    const sy = h * 0.32 - i * h * 0.21;
    partBox(g, w * 0.92, h * 0.11, 0.03, partMats.lightWood, 0, sy, 0.055, 0.55, 0, 0, false);
  }
  if (shutters) {
    for (const sgn of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(sgn * (w / 2 + fw), 0, 0.06);
      sh.rotation.y = sgn * -0.38; // swung slightly open
      const sw = w * 0.42;
      for (let p = 0; p < 3; p++) {
        partBox(sh, sw, h * 0.3, 0.045, partMats.midWood, sgn * sw / 2, h * 0.32 - p * h * 0.32, 0);
      }
      partBox(sh, sw, h * 0.09, 0.06, partMats.darkWood, sgn * sw / 2, h * 0.3, 0.02);
      partBox(sh, sw, h * 0.09, 0.06, partMats.darkWood, sgn * sw / 2, -h * 0.3, 0.02);
      g.add(sh);
    }
  }
  return g;
}

// Door assembly: 5 planks, ledges + diagonal brace, iron hinges, ring handle
// (torus), step. Faces +z, origin at door center.
export function doorUnit(parent, w, h) {
  const g = new THREE.Group();
  parent.add(g);
  const mats = [partMats.midWood, partMats.darkWood, partMats.lightWood, partMats.midWood, partMats.darkWood];
  const pw = w / 5;
  for (let i = 0; i < 5; i++) {
    partBox(g, pw - 0.025, h, 0.08, mats[i], -w / 2 + pw * (i + 0.5), 0, 0);
  }
  // ledges + diagonal brace
  partBox(g, w * 0.94, h * 0.1, 0.05, partMats.darkWood, 0, h * 0.36, 0.06);
  partBox(g, w * 0.94, h * 0.1, 0.05, partMats.darkWood, 0, -h * 0.36, 0.06);
  const diagLen = Math.hypot(w * 0.8, h * 0.62);
  partBox(g, diagLen, h * 0.09, 0.045, partMats.darkWood, 0, 0, 0.065, 0, 0, Math.atan2(h * 0.62, w * 0.8));
  // iron strap hinges on the left edge
  for (const hy of [h * 0.3, -h * 0.3]) {
    partBox(g, w * 0.4, h * 0.055, 0.035, partMats.iron, -w * 0.24, hy, 0.09, 0, 0, 0, false);
    nailHead(g, -w * 0.06, hy, 0.12);
  }
  // ring handle: mount + torus ring + knob
  partCyl(g, 0.05, 0.06, 0.07, partMats.iron, w * 0.32, h * 0.04, 0.08, Math.PI / 2, 0, 0, 8);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 16), partMats.iron);
  ring.position.set(w * 0.32, h * 0.04 - 0.11, 0.13);
  ring.castShadow = true;
  g.add(ring);
  // step plank in front of the door
  partBox(g, w * 1.25, 0.09, 0.34, partMats.midWood, 0, -h / 2 - 0.04, 0.16);
  return g;
}

// Riveted patch plate with a scratch streak.
export function patchPlate(parent, w, h, mat, x, y, z, rz = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.z = rz;
  parent.add(g);
  partBox(g, w, h, 0.06, mat, 0, 0, 0);
  partBox(g, w * 0.7, h * 0.09, 0.02, partMats.iron, w * 0.05, h * 0.22, 0.04, 0, 0, 0.5, false);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    nailHead(g, sx * (w / 2 - 0.09), sy * (h / 2 - 0.09), 0.05);
  }
  return g;
}

// Chimney built from stacked, slightly jittered stone courses + cap slab.
export function stoneChimney(w, h, d) {
  const g = new THREE.Group();
  const rows = Math.max(3, Math.round(h / 0.34));
  const rowH = h / rows;
  for (let i = 0; i < rows; i++) {
    const mat = i % 2 ? partMats.stone : partMats.stoneDark;
    partBox(g,
      w * (1 + (Math.random() - 0.5) * 0.1), rowH * 0.9, d * (1 + (Math.random() - 0.5) * 0.1), mat,
      (Math.random() - 0.5) * 0.07, rowH * (i + 0.5), (Math.random() - 0.5) * 0.07,
      0, (Math.random() - 0.5) * 0.06, 0);
  }
  partBox(g, w * 1.3, rowH * 0.55, d * 1.3, partMats.stoneDark, 0, h + rowH * 0.27, 0);
  partBox(g, w * 0.55, 0.08, d * 0.55, new THREE.MeshBasicMaterial({ color: 0x14100c }), 0, h + rowH * 0.58, 0, 0, 0, 0, false);
  return g;
}

// Grass tuft = 3 tilted cones merged (one geometry, instanced everywhere).
export function tuftGeometry() {
  const parts = [];
  const base = new THREE.ConeGeometry(0.16, 0.55, 5);
  base.translate(0, 0.27, 0);
  parts.push(base);
  const l = base.clone(); l.rotateZ(0.4); l.translate(-0.09, -0.02, 0.03);
  parts.push(l);
  const r = base.clone(); r.rotateZ(-0.38); r.rotateY(1.2); r.translate(0.09, -0.02, -0.03);
  parts.push(r);
  return mergeGeometries(parts);
}


// Merge every static mesh under `root` into ONE mesh per material (transforms
// baked relative to root). LineSegments/sprites keep their place via attach().
// InstancedMeshes and meshes flagged userData.noMerge are left untouched.
// Visual result identical; draw calls collapse from hundreds to a handful.
export function mergePartsByMaterial(root, stopAt = null) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map();
  const toRemove = [];
  // Walk manually so we can refuse to descend into nested animated pivots
  // (origami roof/porch hinges): merging across a hinge would bake it open.
  const walk = (o, isRoot) => {
    if (!isRoot && stopAt && stopAt.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.userData.noMerge && !Array.isArray(o.material) && o.material) {
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(m);
    const key = o.material.uuid;
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, geos: [], cast: false });
    const e = byMat.get(key);
    e.geos.push(g);
    e.cast = e.cast || o.castShadow;
    toRemove.push(o);
    }
    for (const c of o.children) walk(c, false);
  };
  walk(root, true);
  const removeSet = new Set(toRemove);
  // Preserve non-mesh children (ink edge lines etc.) by re-homing them first
  for (const o of toRemove) {
    const kids = [...o.children].filter((c) => !removeSet.has(c) && !c.isMesh);
    for (const k of kids) root.attach(k);
  }
  for (const o of toRemove) if (o.parent) o.parent.remove(o);
  for (const e of byMat.values()) {
    const merged = e.geos.length > 1 ? mergeGeometries(e.geos, false) : e.geos[0];
    const geos = merged ? [merged] : e.geos; // fallback: keep unmerged if attributes clash
    for (const g of geos) {
      const mesh = new THREE.Mesh(g, e.mat);
      mesh.castShadow = e.cast;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  return root;
}
