import * as THREE from 'three';
import { partBox, partMats, plankWall, windowUnit, doorUnit, patchPlate, mergePartsByMaterial } from './parts.js';

// ============================================================================
//  CINDERFALL — Hand-Inked Pen & Crosshatch Origami Engine
//  Inspired by hand-drawn black-ink architectural paper-model cutouts.
// ============================================================================

const inkEdgeMat = new THREE.LineBasicMaterial({
  color: 0x1b1715,
  transparent: true,
  opacity: 0.9
});

// Draws a weathered corrugated-cardboard & scrap-metal patchwork wall —
// layered panels of brown cardboard, rusty sheets and faded paint, riveted
// and stitched together like the reference shanty sculptures. Handmade,
// dilapidated, but sunlit in Scene A; the witch's house tints it darker.
export function makeInkWallTexture(variant = 'front', hasScorch = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const R = Math.random;

  // Cardboard base
  ctx.fillStyle = '#9c7c56';
  ctx.fillRect(0, 0, 256, 256);

  // Layered patch panels (overlapping scrap sheets)
  const panelCols = ['#8a6a48', '#ab8a62', '#7d6244', '#96795a', '#6f5b40', '#a3825c', '#87704f'];
  for (let i = 0; i < 16; i++) {
    const px = R() * 180 - 20, py = R() * 180 - 10;
    const pw = 70 + R() * 130, ph = 55 + R() * 110;
    ctx.fillStyle = panelCols[(R() * panelCols.length) | 0];
    ctx.globalAlpha = 0.55 + R() * 0.4;
    ctx.fillRect(px, py, pw, ph);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(38,26,16,0.65)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(px, py, pw, ph);
    // stitch dashes along the seam
    ctx.strokeStyle = 'rgba(30,20,12,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(px + 5, py + 5, pw - 10, ph - 10);
    ctx.setLineDash([]);
  }

  // Corrugation ribs (vertical fluting of cardboard / iron)
  for (let x = 2; x < 256; x += 7) {
    ctx.fillStyle = 'rgba(52,36,20,0.13)';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(255,238,200,0.09)';
    ctx.fillRect(x + 3, 0, 2, 256);
  }
  // Horizontal plank seams
  ctx.fillStyle = 'rgba(40,28,16,0.35)';
  for (let y = 42; y < 256; y += 42) ctx.fillRect(0, y, 256, 3);

  // Rust streaks bleeding down from seams
  for (let i = 0; i < 26; i++) {
    const x = R() * 256, y0 = R() * 120, len = 30 + R() * 90;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, 'rgba(122,66,36,0.4)');
    g.addColorStop(1, 'rgba(122,66,36,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, 3 + R() * 5, len);
  }
  // Dark grime blotches
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = 'rgba(46,32,18,0.16)';
    ctx.beginPath();
    ctx.ellipse(R() * 256, R() * 256, 8 + R() * 26, 5 + R() * 16, R() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Rivets / nails
  ctx.fillStyle = 'rgba(24,16,10,0.8)';
  for (let i = 0; i < 46; i++) {
    ctx.beginPath();
    ctx.arc(R() * 256, R() * 256, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Torn corner revealing pale inner cardboard
  ctx.fillStyle = '#c8ab7e';
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(214, 0); ctx.lineTo(256, 34); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,16,0.7)'; ctx.lineWidth = 2; ctx.stroke();

  // Aging pass: translucent tape strips, scratches, ground-in grime at the base
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(R() * 256, R() * 256); ctx.rotate((R() - 0.5) * 0.9);
    ctx.fillStyle = 'rgba(240,226,188,0.4)';
    ctx.fillRect(-26, -8, 52, 16);
    ctx.strokeStyle = 'rgba(120,96,64,0.35)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(-26, -8, 52, 16);
    ctx.restore();
  }
  for (let i = 0; i < 22; i++) {
    const x = R() * 256, y = R() * 256, a = R() * Math.PI, l = 10 + R() * 34;
    ctx.strokeStyle = 'rgba(235,225,200,0.35)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  const grime = ctx.createLinearGradient(0, 150, 0, 256);
  grime.addColorStop(0, 'rgba(34,24,14,0)');
  grime.addColorStop(1, 'rgba(34,24,14,0.38)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 150, 256, 106);
  // corner hatch wear (old ink rubbing away)
  ctx.strokeStyle = 'rgba(60,46,32,0.3)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const x = R() * 40, y = 216 + R() * 40;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 8, y - 7); ctx.stroke();
  }

  // Ink border frame
  ctx.strokeStyle = 'rgba(28,20,12,0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 250, 250);

  if (variant === 'front') {
    // Slatted window, upper left — dark opening, blind slats, leaning shutter
    ctx.fillStyle = '#221812';
    ctx.fillRect(36, 40, 66, 58);
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 4;
    ctx.strokeRect(36, 40, 66, 58);
    ctx.fillStyle = 'rgba(158,122,84,0.9)';
    for (let sy = 48; sy < 94; sy += 9) ctx.fillRect(40, sy, 58, 4);
    ctx.save();
    ctx.translate(112, 62); ctx.rotate(0.14);
    ctx.fillStyle = '#7d6244';
    ctx.fillRect(-13, -30, 26, 62);
    ctx.strokeStyle = 'rgba(30,20,12,0.8)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(-13, -30, 26, 62);
    ctx.restore();

    // Small square window, upper right — one warm lit pane among slats
    ctx.fillStyle = '#221812';
    ctx.fillRect(158, 44, 54, 50);
    ctx.strokeRect(158, 44, 54, 50);
    ctx.fillStyle = '#d9a84e';
    ctx.globalAlpha = 0.85;
    ctx.fillRect(164, 50, 18, 16);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(158,122,84,0.9)';
    for (let sy = 56; sy < 92; sy += 9) ctx.fillRect(188, sy, 20, 4);
    ctx.fillRect(164, 72, 18, 4);

    // Faded teal paint patch with rivets (a painted-over sign, no words)
    ctx.fillStyle = 'rgba(95,122,114,0.85)';
    ctx.fillRect(164, 112, 62, 34);
    ctx.strokeStyle = 'rgba(30,24,18,0.8)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(164, 112, 62, 34);
    ctx.fillStyle = 'rgba(24,16,10,0.85)';
    for (const [rx, ry] of [[168, 116], [222, 116], [168, 142], [222, 142]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 2.4, 0, Math.PI * 2); ctx.fill();
    }

    // Corrugated door, bottom center — X-braced planks, iron handle
    ctx.fillStyle = '#6e5138';
    ctx.fillRect(98, 150, 62, 100);
    ctx.strokeStyle = '#2c1e12'; ctx.lineWidth = 4;
    ctx.strokeRect(98, 150, 62, 100);
    for (let x = 106; x < 158; x += 8) {
      ctx.fillStyle = 'rgba(40,26,14,0.25)';
      ctx.fillRect(x, 152, 2, 96);
    }
    ctx.strokeStyle = '#4a3826'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(100, 156); ctx.lineTo(158, 244); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(158, 156); ctx.lineTo(100, 244); ctx.stroke();
    ctx.fillStyle = '#1e140c';
    ctx.beginPath(); ctx.arc(150, 202, 4, 0, Math.PI * 2); ctx.fill();
    // step plank under the door
    ctx.fillStyle = '#7d6244';
    ctx.fillRect(92, 248, 74, 7);

    // Blank little sign plank beside the door (deliberately wordless)
    ctx.save();
    ctx.translate(74, 168); ctx.rotate(-0.18);
    ctx.fillStyle = '#cbb693';
    ctx.fillRect(-22, -9, 44, 18);
    ctx.strokeStyle = 'rgba(40,28,16,0.85)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(-22, -9, 44, 18);
    ctx.restore();
  } else {
    // Side wall: one slatted window, diagonal brace planks, patched square
    ctx.fillStyle = '#221812';
    ctx.fillRect(92, 56, 72, 60);
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 4;
    ctx.strokeRect(92, 56, 72, 60);
    ctx.fillStyle = 'rgba(158,122,84,0.9)';
    for (let sy = 64; sy < 112; sy += 9) ctx.fillRect(96, sy, 64, 4);
    // diagonal brace planks
    ctx.strokeStyle = 'rgba(58,40,24,0.9)';
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(14, 200); ctx.lineTo(104, 126); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(242, 200); ctx.lineTo(152, 126); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(24,16,10,0.7)';
    // riveted patch plate, lower right
    ctx.fillStyle = '#8a6a48';
    ctx.fillRect(176, 168, 56, 48);
    ctx.strokeStyle = 'rgba(30,20,12,0.85)'; ctx.lineWidth = 3;
    ctx.strokeRect(176, 168, 56, 48);
    ctx.fillStyle = 'rgba(24,16,10,0.9)';
    for (const [rx, ry] of [[182, 174], [226, 174], [182, 210], [226, 210]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Exposed corrugated edge along the bottom (torn cardboard fluting)
  ctx.fillStyle = '#7a5c3e';
  ctx.fillRect(0, 240, 256, 16);
  for (let x = 2; x < 256; x += 9) {
    ctx.fillStyle = 'rgba(30,20,10,0.55)';
    ctx.beginPath();
    ctx.ellipse(x + 4, 248, 4, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (hasScorch) {
    const g = ctx.createRadialGradient(200, 60, 6, 200, 60, 120);
    g.addColorStop(0, 'rgba(14,9,6,0.88)');
    g.addColorStop(0.6, 'rgba(20,12,8,0.45)');
    g.addColorStop(1, 'rgba(20,12,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Draws a corrugated iron-sheet roof: fluted stripes, sheet seams with
// rivet rows, rust bloom and faded paint patches.
export function makeInkRoofTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const R = Math.random;

  ctx.fillStyle = '#8d7a68';
  ctx.fillRect(0, 0, 256, 256);

  // Corrugation fluting: light/dark stripe pairs
  for (let x = 0; x < 256; x += 18) {
    const g = ctx.createLinearGradient(x, 0, x + 18, 0);
    g.addColorStop(0, 'rgba(255,244,220,0.20)');
    g.addColorStop(0.45, 'rgba(255,244,220,0.02)');
    g.addColorStop(1, 'rgba(30,20,12,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 18, 256);
  }

  // Sheet seams (horizontal) with rivet rows
  ctx.fillStyle = 'rgba(34,24,14,0.55)';
  for (let y = 62; y < 256; y += 64) ctx.fillRect(0, y, 256, 3);
  ctx.fillStyle = 'rgba(22,15,9,0.85)';
  for (let y = 66; y < 256; y += 64) {
    for (let x = 10; x < 256; x += 24) {
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Vertical sheet joins
  ctx.fillStyle = 'rgba(34,24,14,0.4)';
  for (let x = 84; x < 256; x += 88) ctx.fillRect(x, 0, 3, 256);

  // Rust bloom patches
  for (let i = 0; i < 34; i++) {
    const x = R() * 256, y = R() * 256, r = 10 + R() * 42;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(130,70,38,0.5)');
    g.addColorStop(1, 'rgba(130,70,38,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Faded paint patches (old signs / painted sheets, wordless)
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = ['rgba(150,90,70,0.5)', 'rgba(95,122,114,0.45)', 'rgba(170,150,110,0.5)'][(R() * 3) | 0];
    ctx.fillRect(R() * 200, R() * 220, 40 + R() * 60, 24 + R() * 30);
  }
  // Grime streaks running down the flutes
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(40,28,16,0.18)';
    ctx.fillRect(R() * 256, R() * 180, 2 + R() * 3, 30 + R() * 70);
  }

  // long drip streaks following the flutes + bright scratch glints
  for (let i = 0; i < 24; i++) {
    const x = R() * 256, len = 50 + R() * 150;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(122,66,36,0.42)'); g.addColorStop(1, 'rgba(122,66,36,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, R() * 90, 2.5 + R() * 2.5, len);
  }
  for (let i = 0; i < 20; i++) {
    const x = R() * 256, y = R() * 256, l = 8 + R() * 30;
    ctx.strokeStyle = 'rgba(230,220,198,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l * 0.4, y + l); ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(28,20,12,0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 250, 250);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Generates matching Roughness, Ambient Occlusion (AO), and Bump/Normal maps
// from a procedural paper-grain canvas so every hand-inked wall & roof reacts to candlelight.
function makePaperPBRMaps() {
  const size = 256;
  const rc = document.createElement('canvas');
  const ac = document.createElement('canvas');
  const bc = document.createElement('canvas');
  rc.width = ac.width = bc.width = size;
  rc.height = ac.height = bc.height = size;
  const rctx = rc.getContext('2d');
  const actx = ac.getContext('2d');
  const bctx = bc.getContext('2d');

  // Roughness: matte paper (~0.92) with slight shiny ink variation
  rctx.fillStyle = '#ebebeb';
  rctx.fillRect(0, 0, size, size);
  // AO: soft darkened edges/creases around panel perimeter
  actx.fillStyle = '#ffffff';
  actx.fillRect(0, 0, size, size);
  const aoGrad = actx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.65);
  aoGrad.addColorStop(0, 'rgba(255,255,255,0)');
  aoGrad.addColorStop(1, 'rgba(95,82,70,0.48)');
  actx.fillStyle = aoGrad;
  actx.fillRect(0, 0, size, size);
  // Bump/Normal: subtle paper fiber tooth
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 108 + Math.floor(Math.random() * 44);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(180,180,180,0.2)' : 'rgba(250,250,250,0.18)';
    rctx.fillRect(x, y, 3, 2);
  }

  const roughnessMap = new THREE.CanvasTexture(rc);
  const aoMap = new THREE.CanvasTexture(ac);
  const bumpMap = new THREE.CanvasTexture(bc);
  return { roughnessMap, aoMap, bumpMap };
}

const pbrMaps = makePaperPBRMaps();

const roofTex = makeInkRoofTexture();
const wallSideTex = makeInkWallTexture('side', false);
const wallFrontClean = makeInkWallTexture('front', false);
const wallFrontScorch = makeInkWallTexture('front', true);

function makeMat(tex, tint = '#ffffff') {
  return new THREE.MeshStandardMaterial({
    color: tint,
    map: tex,
    bumpMap: tex,
    bumpScale: 0.6,
    roughnessMap: pbrMaps.roughnessMap,
    roughness: 0.94,
    aoMap: pbrMaps.aoMap,
    aoMapIntensity: 0.55,
    metalness: 0.0,
    side: THREE.DoubleSide
  });
}

function smoothstep(x) {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function buildPanelMesh(w, h, mat) {
  const geo = new THREE.PlaneGeometry(w, h);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), inkEdgeMat.clone()));
  return mesh;
}

// Shared scrap materials for the riveted-on patch plates / planks
const scrapRustMat = new THREE.MeshStandardMaterial({ color: 0x8a5a38, roughness: 0.85, metalness: 0.35 });
const scrapTealMat = new THREE.MeshStandardMaterial({ color: 0x5f7a72, roughness: 0.9, metalness: 0.15 });
const scrapCreamMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.95 });
const scrapDarkMat = new THREE.MeshStandardMaterial({ color: 0x5d4630, roughness: 0.95 });

// Little 3D patch plates, a leaning plank and a blank sign nailed to a panel
// (mesh-local coords: plane centered at origin, front face +z).
function addScrapDecor(mesh, w, h) {
  // Plank-by-plank wall relief over the textured backing panel
  plankWall(mesh, w * 0.98, h * 0.98, { planks: 8, z: 0.04 });

  // Assembled plank door with braces, hinges and ring handle (covers texture door)
  const door = doorUnit(mesh, w * 0.27, h * 0.44);
  door.position.set(0, -h * 0.27, 0.1);

  // Assembled windows: slatted, one shuttered/dark, one smaller & lamp-lit
  const winL = windowUnit(mesh, w * 0.24, h * 0.24, { lit: false, shutters: true });
  winL.position.set(-w * 0.26, h * 0.24, 0.1);
  const winR = windowUnit(mesh, w * 0.2, h * 0.2, { lit: true, shutters: false });
  winR.position.set(w * 0.27, h * 0.27, 0.1);

  // Riveted patch plates at wonky angles
  patchPlate(mesh, w * 0.24, h * 0.16, partMats.rust, -w * 0.32, h * 0.08, 0.09, 0.1);
  patchPlate(mesh, w * 0.18, h * 0.13, partMats.teal, w * 0.34, -h * 0.12, 0.09, -0.16);

  // Leaning plank against the wall
  partBox(mesh, w * 0.09, h * 0.4, 0.07, partMats.darkWood, w * 0.4, -h * 0.22, 0.14, 0, 0, 0.36);

  // Blank sign plank beside the door (deliberately wordless)
  const sign = partBox(mesh, w * 0.2, h * 0.09, 0.06, partMats.cream, -w * 0.3, -h * 0.14, 0.1, 0, 0, -0.18);

  // Diagonal braces that (roughly) hold up the porch awning
  for (const sgn of [-1, 1]) {
    partBox(mesh, 0.13, h * 0.28, 0.09, partMats.darkWood, sgn * w * 0.2, h * 0.16, 0.17, 0.7, 0, 0);
  }
  return sign;
}

/**
 * Reusable Origami Engine: declarative hinged paper panels.
 */
export function createOrigamiAssembly(panelDefs) {
  const root = new THREE.Group();
  const entries = [];

  function mount(parent, def) {
    const pivot = new THREE.Group();
    if (def.pos) pivot.position.set(def.pos[0], def.pos[1], def.pos[2]);

    const mesh = buildPanelMesh(def.w, def.h, def.mat);
    if (def.meshOffset) mesh.position.set(def.meshOffset[0], def.meshOffset[1], def.meshOffset[2]);
    if (def.meshRot) mesh.rotation.set(def.meshRot[0], def.meshRot[1], def.meshRot[2]);
    if (def.decor) def.decor(mesh);

    pivot.add(mesh);
    parent.add(pivot);

    entries.push({
      pivot,
      axis: def.axis || 'x',
      from: def.from ?? 0,
      to: def.to ?? 0,
      range: def.range || [0, 1]
    });

    if (def.children) {
      for (const child of def.children) mount(pivot, child);
    }
  }

  for (const def of panelDefs) mount(root, def);

  // Collapse each panel's many parts into one mesh per material (same look,
  // a fraction of the draw calls). Per-pivot ONLY: nested hinge pivots
  // (roofs, porch) are stop-points so their animation survives the merge.
  const pivotSet = new Set(entries.map((e) => e.pivot));
  for (const e of entries) mergePartsByMaterial(e.pivot, pivotSet);

  function setFold(t) {
    const clamped = Math.max(0, Math.min(1, t));
    root.visible = clamped > 0.01;
    if (!root.visible) return;
    for (const e of entries) {
      const [s, en] = e.range;
      const local = smoothstep((clamped - s) / Math.max(0.0001, en - s));
      e.pivot.rotation[e.axis] = e.from + (e.to - e.from) * local;
    }
  }

  setFold(0);
  return { group: root, setFold };
}

/**
 * Hand-inked paper-model house preset with clean, non-overlapping gable roof.
 */
export function createOrigamiHouseDef(w, h, d, roofHex = '#cf9a72', hasScorch = false, wallTint = '#ffffff') {
  const R = Math.random;
  const frontMat = makeMat(hasScorch ? wallFrontScorch : wallFrontClean, wallTint);
  const sideTint = new THREE.Color(wallTint).multiplyScalar(0.88);
  const sideMat = makeMat(wallSideTex, sideTint);
  const roofMat = makeMat(roofTex, roofHex);
  const upperTint = new THREE.Color(wallTint).multiplyScalar(0.76);
  const upperFrontMat = makeMat(hasScorch ? wallFrontScorch : wallFrontClean, upperTint);
  const upperSideMat = makeMat(wallSideTex, upperTint);

  function gableDecor(vd, vh, roofH, mat) {
    return (mesh) => {
      const win = windowUnit(mesh, vd * 0.3, vh * 0.26, { lit: false, shutters: true });
      win.position.set(0, vh * 0.12, 0.06);
      patchPlate(mesh, vd * 0.22, vh * 0.14, partMats.rust, -vd * 0.2, -vh * 0.28, 0.06, 0.14);
      const shape = new THREE.Shape();
      shape.moveTo(-vd / 2, 0);
      shape.lineTo(vd / 2, 0);
      shape.lineTo(0, roofH);
      shape.closePath();
      const gGeo = new THREE.ShapeGeometry(shape);
      const gable = new THREE.Mesh(gGeo, mat);
      gable.position.set(0, vh / 2, 0);
      gable.add(new THREE.LineSegments(new THREE.EdgesGeometry(gGeo), inkEdgeMat.clone()));
      mesh.add(gable);
    };
  }

  // One boxy volume: 4 hinged walls + gable roof slopes on front/back.
  function volume(cx, baseY, cz, vw, vh, vd, roofH, fMat, sMat, rMat, range, roofRange, isMain = false) {
    const slopeLen = Math.hypot(vd / 2, roofH);
    const slopeAngle = Math.atan2(vd / 2, roofH);
    const roofPatch = (mesh) => {
      // Seam battens nailed across the corrugated slope (separate thin parts)
      for (const by of [-slopeLen * 0.28,-slopeLen * 0.02, slopeLen * 0.26]) {
        partBox(mesh, vw * 1.02, 0.13, 0.09, partMats.darkWood, 0, by, 0.05, 0, 0, (Math.random() - 0.5) * 0.03);
      }
      // Scrap sheet nailed over one roof slope + a sticking vent pipe
      const patch = new THREE.Mesh(new THREE.BoxGeometry(vw * 0.34, slopeLen * 0.5, 0.07), scrapRustMat);
      patch.position.set(-vw * 0.16, 0, 0.08);
      patch.rotation.z = 0.13;
      patch.castShadow = true;
      mesh.add(patch);
      if (!hasScorch) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.5, 8), scrapDarkMat);
        pipe.position.set(vw * 0.3, slopeLen * 0.2, 0.35);
        pipe.rotation.z = 0.16; // crooked, like everything else here
        pipe.castShadow = true;
        mesh.add(pipe);
      }
    };
    const frontChildren = [{
      w: vw + 0.15, h: slopeLen, mat: rMat,
      pos: [0, vh, 0],
      meshOffset: [0, slopeLen / 2, 0],
      axis: 'x', from: -Math.PI / 2, to: -slopeAngle, range: roofRange,
      decor: isMain ? roofPatch : undefined
    }];
    if (isMain) {
      // Porch awning: corrugated sheet hinged off the front wall, tilting down
      frontChildren.push({
        w: vw * 0.56, h: 2.3, mat: rMat,
        pos: [0, vh * 0.6, 0.05],
        meshOffset: [0, 0.55, 0],
        meshRot: [1.92, 0, 0],
        axis: 'x', from: -0.85, to: 0, range: [0.5, 0.82]
      });
    }
    return [
      {
        w: vw, h: vh, mat: fMat,
        pos: [cx, baseY, cz + vd / 2],
        meshOffset: [0, vh / 2, 0],
        axis: 'x', from: -Math.PI / 2, to: 0, range,
        decor: isMain ? (mesh) => addScrapDecor(mesh, vw, vh) : undefined,
        children: frontChildren
      },
      {
        w: vw, h: vh, mat: sMat,
        pos: [cx, baseY, cz - vd / 2],
        meshOffset: [0, vh / 2, 0],
        axis: 'x', from: -Math.PI / 2, to: 0, range,
        children: [{
          w: vw + 0.15, h: slopeLen, mat: rMat,
          pos: [0, vh, 0],
          meshOffset: [0, slopeLen / 2, 0],
          axis: 'x', from: Math.PI / 2, to: slopeAngle, range: roofRange
        }]
      },
      {
        w: vd, h: vh, mat: sMat,
        pos: [cx - vw / 2, baseY, cz],
        meshOffset: [0, vh / 2, 0],
        meshRot: [0, Math.PI / 2, 0],
        axis: 'x', from: -Math.PI / 2, to: 0, range: [range[0] + 0.05, range[1] + 0.05],
        decor: gableDecor(vd, vh, roofH, sMat)
      },
      {
        w: vd, h: vh, mat: sMat,
        pos: [cx + vw / 2, baseY, cz],
        meshOffset: [0, vh / 2, 0],
        meshRot: [0, Math.PI / 2, 0],
        axis: 'x', from: -Math.PI / 2, to: 0, range: [range[0] + 0.05, range[1] + 0.05],
        decor: gableDecor(vd, vh, roofH, sMat)
      }
    ];
  }

  // --- Composition (all dimensions relative to the nominal w/h/d) ---
  const sideSign = R() > 0.5 ? 1 : -1;

  // Main volume (ground floor), shifted away from the annex side
  const mw = w * 0.9, mh = h * 0.66, md = d * 0.92;
  const mainX = -sideSign * w * 0.05;
  const mainRoofH = h * 0.3;

  // Upper volume piled on top, offset to the back — pokes through the main
  // roof slopes like the stacked shacks in the reference.
  const uw = w * 0.56, uh = h * 0.4, ud = d * 0.62;
  const upX = mainX - sideSign * w * 0.13 + (R() - 0.5) * 0.4;
  const upZ = -d * 0.07;
  const upBaseY = mh * 0.9;
  const upRoofH = h * 0.2;

  // Lean-to annex on one side, with a single slanted sheet roof
  const aw = w * 0.42, ah = h * 0.42, ad = d * 0.74;
  const ax = mainX + sideSign * (mw / 2 + aw / 2 - 0.16);
  const az = d * 0.05;
  const drop = Math.tan(0.24) * ad;
  const annexFrontH = Math.max(1.1, ah - drop - 0.15);
  const annexSlopeLen = Math.hypot(ad + 0.6, drop + 0.3);
  const annexSlopeA = Math.atan2(drop + 0.3, ad + 0.6);

  const defs = [
    ...volume(mainX, 0, 0, mw, mh, md, mainRoofH, frontMat, sideMat, roofMat, [0, 0.6], [0.45, 1.0], true),
    ...volume(upX, upBaseY, upZ, uw, uh, ud, upRoofH, upperFrontMat, upperSideMat, roofMat, [0.3, 0.85], [0.62, 1.0], false),

    // Annex front wall (lower, meets the slanted sheet halfway)
    {
      w: aw, h: annexFrontH, mat: sideMat,
      pos: [ax, 0, az + ad / 2],
      meshOffset: [0, annexFrontH / 2, 0],
      axis: 'x', from: -Math.PI / 2, to: 0, range: [0.15, 0.65]
    },
    // Annex back wall (full height, holds the high edge of the sheet)
    {
      w: aw, h: ah, mat: sideMat,
      pos: [ax, 0, az - ad / 2],
      meshOffset: [0, ah / 2, 0],
      axis: 'x', from: -Math.PI / 2, to: 0, range: [0.15, 0.65]
    },
    // Annex outer wall with a triangular top rising toward the back
    {
      w: ad, h: annexFrontH, mat: sideMat,
      pos: [ax + sideSign * (aw / 2), 0, az],
      meshOffset: [0, annexFrontH / 2, 0],
      meshRot: [0, Math.PI / 2, 0],
      axis: 'x', from: -Math.PI / 2, to: 0, range: [0.2, 0.7],
      decor: (mesh) => {
        const rise = ah - annexFrontH;
        if (rise <= 0.05) return;
        const shape = new THREE.Shape();
        shape.moveTo(-ad / 2, 0);
        shape.lineTo(ad / 2, 0);
        shape.lineTo(ad / 2, rise);
        shape.closePath();
        const gGeo = new THREE.ShapeGeometry(shape);
        const tri = new THREE.Mesh(gGeo, sideMat);
        tri.position.set(0, annexFrontH / 2, 0);
        tri.add(new THREE.LineSegments(new THREE.EdgesGeometry(gGeo), inkEdgeMat.clone()));
        mesh.add(tri);
      }
    },
    // Annex slanted sheet roof: hangs flat behind the annex, sweeps up over
    {
      w: aw + 0.85, h: annexSlopeLen, mat: roofMat,
      pos: [ax, ah, az - ad / 2 + 0.15],
      meshOffset: [0, annexSlopeLen / 2, 0],
      axis: 'x', from: Math.PI, to: Math.PI / 2 + annexSlopeA, range: [0.4, 0.85]
    }
  ];
  return defs;
}
