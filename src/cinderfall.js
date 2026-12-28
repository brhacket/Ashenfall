import * as THREE from 'three';
import { makeInkRoofTexture } from './origami.js'; // roof painter kept; houses no longer fold
import { createSceneTransition } from './transition.js';
import { partBox, partCyl, partMats, stoneChimney, tuftGeometry, heightToNormalTexture, mergePartsByMaterial, windowUnit, doorUnit, patchPlate } from './parts.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ============================================================================
//  CINDERFALL — Huge 3D Open-Book World + Opening Animation + Multi-Angle 2D Sprite
//  Rule: ZERO dialogue. Symbol-only communication.
// ============================================================================

const container = document.getElementById('app');
const symbolBubble = document.getElementById('symbolBubble');
const symbolSvg = document.getElementById('symbolSvg');

const SYMBOLS = {
  tooth: `<path d="M11,16 Q9,6 20,8 Q31,6 29,16 Q28,25 25,34 Q22,36 20,28 Q18,36 15,34 Q12,25 11,16 Z" fill="#faf6ef" stroke="#241c1a" stroke-width="2.5"/>`,
  flame: `<path d="M20,6 Q30,18 26,28 Q20,34 14,28 Q10,18 20,6 Z" fill="#e86a2c" stroke="#241c1a" stroke-width="2.5"/>`
};

let bubbleTimer = null;
function showSymbol(name, ms = 2200) {
  symbolSvg.innerHTML = SYMBOLS[name] || '';
  symbolBubble.classList.remove('hidden');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => symbolBubble.classList.add('hidden'), ms);
}

// ============================================================================
//  TWO COMPOSED SCENES — one whole map, two complete worlds layered together:
//    • SCENE A — THE TOWN in a snowstorm (houses, well, spoon, lamps, tower)
//    • SCENE B — THE WITCH'S FOREST in a snowstorm (witch's house, dead pines)
//
//  Scene B starts MASKED (hidden) underneath Scene A. At the FAR END of the
//  map stands the NPC. Interact with her (symbol only — zero words) and the
//  mask is removed ONLY on the far side of a clipping plane through the
//  Prince: everything BEHIND the camera becomes Scene B, while what the
//  camera sees (the NPC, the tower) stays perfectly stable. Turn around —
//  the town is gone. Countless trees, a trail, the witch's house. A storm.
// ============================================================================

const ZONE_STATES = {
  town: [
    // SCENE A — SUNNY beautiful day: blue sky, warm sun, drifting petals, green town
    {
      skyTint: 0xffffff, bg: 0xa8d4f0, fog: 0xcfe4f2, fogDensity: 0.0026,
      hemiSky: 0xcfe6ff, hemiGround: 0x86a860, hemiIntensity: 0.65,
      moonColor: 0xffdfae, moonIntensity: 1.35,
      candleIntensity: 3.5, candleScale: 0.9,
      particleColor: 0xffc9dc, particleSpeed: -0.55, particleOpacity: 0.75,
      damage: 0.0, treeHealth: 1.0, lampLevel: 1.0,
      sunOpacity: 1.0, starOpacity: 0.0, starDroop: 0.0,
      scorch: 0.0, exposure: 1.06
    }
  ],
  forest: [
    // SCENE B — MIDNIGHT: pitch-dark deep woods, driving snowstorm, witch's house
    {
      skyTint: 0x2e3c5e, bg: 0x05070f, fog: 0x0a0f1c, fogDensity: 0.0125,
      hemiSky: 0x6f87b8, hemiGround: 0x10151f, hemiIntensity: 0.5,
      moonColor: 0x9db4e8, moonIntensity: 0.55,
      candleIntensity: 2.0, candleScale: 0.6,
      particleColor: 0xffffff, particleSpeed: -4.6, particleOpacity: 1.0,
      damage: 0.1, treeHealth: 0.8, lampLevel: 0.0,
      sunOpacity: 0.0, starOpacity: 0.85, starDroop: 0.55,
      scorch: 0.0, exposure: 0.95
    }
  ]
};

const COLOR_KEYS = ['skyTint', 'bg', 'fog', 'hemiSky', 'hemiGround', 'moonColor', 'particleColor'];
const NUM_KEYS = ['fogDensity', 'hemiIntensity', 'moonIntensity', 'candleIntensity', 'candleScale',
  'particleSpeed', 'particleOpacity', 'damage', 'treeHealth', 'lampLevel',
  'sunOpacity', 'starOpacity', 'starDroop', 'scorch', 'exposure'];

function cloneState(s) {
  const c = { ...s };
  for (const key of COLOR_KEYS) c[key] = new THREE.Color(s[key]);
  return c;
}

function lerpState(current, target, dt) {
  const k = Math.min(1, dt * 0.85); // sunny day melts into midnight storm over ~2s (masked by the gust)
  for (const key of COLOR_KEYS) current[key].lerp(target[key], k);
  for (const key of NUM_KEYS) current[key] += (target[key] - current[key]) * k;
}

// Scene runtime: 'town' (Scene A visible) or 'forest' (Scene B unmasked behind the camera)
const zoneStateIdx = { town: 0, forest: 0 }; // each composed scene uses its single storm state [0]
let activeScene = 'town';
let swapTriggered = false;
let gust = 0; // storm whiteout gust that masks the swap instant (decays in animate)

// ============================================================================
//  THE MASK — PER-OBJECT LATCHING (whole objects, never sliced, never in view):
//  After interacting with the NPC, every registered object/tile watches the
//  camera. The moment its centre has been fully behind the camera (past
//  ~90 degrees plus its own angular size, i.e. provably outside the frame),
//  it flips — town version off, forest version on — and stays flipped.
//  The forest therefore creeps through the world exactly as you look away.
//  atmosphereMix (flipped fraction) drives sky, lights and color grading.
// ============================================================================
// Reusable scene-transition controller (see src/transition.js) — created once
// the two scene groups exist; registerFlip() below is the local shorthand.
let sceneTransition = null;
let atmosphereMix = 0; // 0 = sunny Scene A ... 1 = midnight Scene B (driven by turn amount)

// Ground tile lookup (for footprint gating): has this spot flipped to forest?
const GROUND_COLS = 36, GROUND_ROWS = 26;
const townTileItems = [];
function isFlippedAt(x, z) {
  if (!sceneTransition || !sceneTransition.triggered) return false;
  const c = Math.max(0, Math.min(GROUND_COLS - 1, Math.floor((x + 66) / (132 / GROUND_COLS))));
  const r = Math.max(0, Math.min(GROUND_ROWS - 1, Math.floor((z + 47) / (94 / GROUND_ROWS))));
  const item = townTileItems[r] && townTileItems[r][c];
  return item ? item.flipped : false;
}

// Circle colliders for solid set-pieces (the Prince must not walk through
// houses, trees, the well...). Resolved in the movement step.
const colliders = [];

function registerFlip(obj, x, z, isForest, radius = 3, isPopup = false, sphere = null) {
  return sceneTransition.register(obj, {
    side: isForest ? 'B' : 'A', x, z, radius, isPopup,
    sphere: sphere || undefined
  });
}

// ---- Scene / Camera / Renderer ----
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16110e);
scene.fog = new THREE.FogExp2(0x16110e, 0.0065);

const texLoader = new THREE.TextureLoader();
// NOTE: the AI town/forest/sky images were square with paper borders and a
// landscape painted into the sky — replaced by the procedural, world-aligned
// canvas art below (makeTownGroundTexture / makeForestGroundTexture / makeSkyTexture).

// ---- PROCEDURAL WORLD ART — painted to the real map coordinates ----
// World is 132 x 94 (x: -66..66, z: -47..47). Canvas top = north (z=-47).
function makeTownGroundTexture() {
  const W = 2048, H = 1460;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  let seed = 987654321;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const X = (x) => (x + 66) / 132 * W;
  const Y = (z) => (z + 47) / 94 * H;
  const S = W / 132; // px per world unit

  const inRoad = (x, z) =>
    Math.abs(x) < 3.6 || Math.abs(z) < 3.3 ||
    Math.abs(Math.abs(x) - 24) < 2.4 || Math.abs(Math.abs(z) - 23) < 2.3 ||
    Math.hypot(x, z) < 8.8;

  // Meadow base
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#7fb457'); base.addColorStop(0.5, '#87bb5b'); base.addColorStop(1, '#74aa4e');
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);

  // Watercolor grass patches
  const grassCols = ['#8fc166', '#6ea34b', '#9cc874', '#79b45c', '#639e44', '#a8cf7e', '#86b45e'];
  for (let i = 0; i < 340; i++) {
    const x = rnd() * W, y = rnd() * H, r = 50 + rnd() * 260;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, grassCols[i % grassCols.length]);
    g.addColorStop(1, 'rgba(127,180,87,0)');
    ctx.globalAlpha = 0.16 + rnd() * 0.22;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dirt lots under every house plot
  const houseLots = [
    [-20, -16], [-30, -24], [-31, -6], [20, -16], [30, -24], [31, -6],
    [-14, -32], [14, -32], [-20, 8], [25, 8], [-30, 18], [30, 18],
    [-19, 30], [24, 30], [-14, 40], [22, 40]
  ];
  for (const [hx, hz] of houseLots) {
    ctx.save();
    ctx.translate(X(hx), Y(hz));
    ctx.rotate((rnd() - 0.5) * 0.12);
    ctx.fillStyle = 'rgba(179,154,109,0.55)';
    ctx.beginPath(); ctx.roundRect(-4.6 * S, -3.8 * S, 9.2 * S, 7.6 * S, 1.2 * S); ctx.fill();
    ctx.strokeStyle = 'rgba(96,74,50,0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Garden soil plots with crop rows
  for (const [gx, gz, gw, gd] of [[-38, -32, 11, 8], [38, -30, 11, 8], [-40, 26, 10, 7], [40, 30, 10, 7], [-32, 38, 10, 7], [34, -38, 10, 7]]) {
    ctx.fillStyle = 'rgba(138,106,72,0.75)';
    ctx.beginPath(); ctx.roundRect(X(gx - gw / 2), Y(gz - gd / 2), gw * S, gd * S, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(90,66,42,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(84,124,58,0.9)';
    for (let r2 = 0; r2 < 4; r2++) {
      for (let cx2 = 0; cx2 < 8; cx2++) {
        const px = X(gx - gw / 2 + 0.9 + cx2 * (gw - 1.8) / 7);
        const py = Y(gz - gd / 2 + 1 + r2 * (gd - 2) / 3);
        ctx.beginPath(); ctx.arc(px, py, 4 + rnd() * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Streets: avenue, main street, side streets, cross streets, plaza
  ctx.fillStyle = '#b7a583';
  ctx.fillRect(X(-3.6), 0, 7.2 * S, H);                    // N-S avenue
  ctx.fillRect(0, Y(-3.3), W, 6.6 * S);                    // E-W main street
  ctx.fillRect(X(-24 - 2.4), 0, 4.8 * S, H);               // west street
  ctx.fillRect(X(24 - 2.4), 0, 4.8 * S, H);                // east street
  ctx.fillRect(0, Y(-23 - 2.3), W, 4.6 * S);               // north cross
  ctx.fillRect(0, Y(23 - 2.3), W, 4.6 * S);                // south cross
  ctx.beginPath(); ctx.arc(X(0), Y(0), 8.8 * S, 0, Math.PI * 2); ctx.fill();

  // Dirt paths from streets to house doors
  ctx.strokeStyle = 'rgba(192,170,126,0.85)';
  ctx.lineCap = 'round';
  for (const [hx, hz] of houseLots) {
    ctx.lineWidth = 2.1 * S;
    ctx.beginPath();
    ctx.moveTo(X(hx), Y(hz));
    ctx.lineTo(X(hx > 0 ? hx - 5 : hx + 5), Y(hz));
    ctx.stroke();
  }

  // Winding trail underlay (the 3D trail segments sit on top of this)
  ctx.strokeStyle = 'rgba(201,176,136,0.5)';
  ctx.lineWidth = 3.4 * S;
  ctx.beginPath();
  for (let z = -46; z <= 46; z += 2) {
    const px = X(trailX(z)), py = Y(z);
    if (z === -46) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Cobble stones scattered on the streets
  const stoneCols = ['#c2b096', '#a89478', '#bfae8f', '#ac9a7d', '#cbbc9e'];
  for (let i = 0; i < 4300; i++) {
    const x = (rnd() - 0.5) * 130, z = (rnd() - 0.5) * 92;
    if (!inRoad(x, z)) continue;
    ctx.save();
    ctx.translate(X(x), Y(z));
    ctx.rotate(rnd() * Math.PI);
    ctx.fillStyle = stoneCols[(rnd() * stoneCols.length) | 0];
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.ellipse(0, 0, (0.18 + rnd() * 0.3) * S, (0.14 + rnd() * 0.22) * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = '#6d5b43';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // bevel light/shade so each cobble reads rounded, not printed
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#fff6de';
    ctx.beginPath();
    ctx.ellipse(-1, -2, (0.16 + rnd() * 0.25) * S, (0.12 + rnd() * 0.18) * S, 0, Math.PI * 1.1, Math.PI * 1.7);
    ctx.stroke();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = '#4a3a28';
    ctx.beginPath();
    ctx.ellipse(1, 2, (0.16 + rnd() * 0.25) * S, (0.12 + rnd() * 0.18) * S, 0, Math.PI * 0.15, Math.PI * 0.75);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Plaza concentric cobble rings
  ctx.strokeStyle = 'rgba(96,80,60,0.5)';
  for (let r2 = 1.2; r2 < 8.8; r2 += 1.05) {
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X(0), Y(0), r2 * S, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#a08a68';
  ctx.beginPath(); ctx.arc(X(0), Y(0), 0.9 * S, 0, Math.PI * 2); ctx.fill();

  // Grass tuft strokes
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() - 0.5) * 130, z = (rnd() - 0.5) * 92;
    if (inRoad(x, z)) continue;
    const px = X(x), py = Y(z);
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(62,100,40,0.55)' : 'rgba(170,210,120,0.5)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (rnd() - 0.5) * 6, py - 4 - rnd() * 6);
    ctx.moveTo(px + 3, py);
    ctx.lineTo(px + 3 + (rnd() - 0.5) * 6, py - 3 - rnd() * 5);
    ctx.stroke();
  }

  // Flower clusters
  const flowerCols = ['#ffffff', '#ffd95e', '#ff9ec4', '#c4b5fd', '#ffb27a'];
  for (let cl = 0; cl < 110; cl++) {
    const cx0 = (rnd() - 0.5) * 124, cz0 = (rnd() - 0.5) * 88;
    if (inRoad(cx0, cz0)) continue;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = flowerCols[(rnd() * flowerCols.length) | 0];
      ctx.beginPath();
      ctx.arc(X(cx0 + (rnd() - 0.5) * 2), Y(cz0 + (rnd() - 0.5) * 2), 2.2 + rnd() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Low stone wall fragments around the plaza corners
  ctx.strokeStyle = '#9b9186'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const [x1, z1, x2, z2] of [[-13, -13, -10, -10], [10, -10, 13, -13], [-13, 10, -10, 13], [10, 13, 13, 10]]) {
    ctx.beginPath(); ctx.moveTo(X(x1), Y(z1)); ctx.lineTo(X(x2), Y(z2)); ctx.stroke();
  }

  // Hand-drawn page frame + edge vignette + speckle
  ctx.strokeStyle = 'rgba(58,44,30,0.5)'; ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, W - 40, H - 40);
  ctx.strokeStyle = 'rgba(58,44,30,0.22)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(30, 30, W - 60, H - 60);
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(40,30,18,0)');
  vg.addColorStop(1, 'rgba(40,30,18,0.2)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeForestGroundTexture() {
  const W = 1400, H = 1000;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  let seed = 246813579;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const X = (x) => (x + 66) / 132 * W;
  const Y = (z) => (z + 47) / 94 * H;

  ctx.fillStyle = '#3d5346'; ctx.fillRect(0, 0, W, H);
  const blobCols = ['#2c4638', '#4a6350', '#35482f', '#3d3654', '#2e4034', '#46543c'];
  for (let i = 0; i < 300; i++) {
    const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 200;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, blobCols[i % blobCols.length]);
    g.addColorStop(1, 'rgba(61,83,70,0)');
    ctx.globalAlpha = 0.2 + rnd() * 0.25;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Snow dusting patches (the forest floor IS the snow blanket now)
  for (let i = 0; i < 560; i++) {
    const x = rnd() * W, y = rnd() * H, r = 14 + rnd() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(219,231,245,0.5)');
    g.addColorStop(1, 'rgba(219,231,245,0)');
    ctx.globalAlpha = 0.22 + rnd() * 0.3;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dark canopy-shadow bushes (top-down), kept off the trail & witch clearing
  for (let i = 0; i < 170; i++) {
    const wx = (rnd() - 0.5) * 126, wz = (rnd() - 0.5) * 90;
    if (Math.abs(wx - trailX(wz)) < 4.5) continue;
    if (Math.hypot(wx - 2, wz - 41) < 10) continue;
    const px = X(wx), py = Y(wz), r = 16 + rnd() * 44;
    ctx.fillStyle = 'rgba(16,30,20,0.5)';
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,130,92,0.35)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 7; k++) {
      const a = rnd() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a) * r * 0.85, py + Math.sin(a) * r * 0.85);
      ctx.stroke();
    }
  }

  // Stones, mushrooms, roots
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = 'rgba(150,152,150,0.7)';
    ctx.beginPath();
    ctx.ellipse(rnd() * W, rnd() * H, 3 + rnd() * 6, 2 + rnd() * 4, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let cl = 0; cl < 40; cl++) {
    const cx0 = rnd() * W, cy0 = rnd() * H;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(196,168,224,0.85)';
      ctx.beginPath(); ctx.arc(cx0 + (rnd() - 0.5) * 18, cy0 + (rnd() - 0.5) * 18, 2.5 + rnd() * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(74,54,38,0.6)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = rnd() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 60, y + (rnd() - 0.5) * 40, x + (rnd() - 0.5) * 90, y + (rnd() - 0.5) * 70);
    ctx.stroke();
  }

  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.7);
  vg.addColorStop(0, 'rgba(6,8,20,0)');
  vg.addColorStop(1, 'rgba(6,8,20,0.35)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Equirect sky for the dome: NO landscape painted in (the old texture had
// hills + giant clouds baked in, which smeared across the horizon).
// Canvas top = zenith, middle = horizon, bottom = below the desk (haze).
function makeSkyTexture() {
  const W = 2048, H = 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  let seed = 135792468;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#2b6cb3');
  g.addColorStop(0.28, '#4f97d9');
  g.addColorStop(0.44, '#8fc3ee');
  g.addColorStop(0.50, '#d9eef9');
  g.addColorStop(0.53, '#a8c8b4');
  g.addColorStop(0.62, '#7d9c8a');
  g.addColorStop(1.00, '#4f7263');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // Warm sun glow low in the east (one azimuth)
  const sun = ctx.createRadialGradient(430, 500, 10, 430, 500, 320);
  sun.addColorStop(0, 'rgba(255,226,160,0.85)');
  sun.addColorStop(0.35, 'rgba(255,214,140,0.35)');
  sun.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = sun;
  ctx.beginPath(); ctx.arc(430, 500, 320, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,244,205,0.95)';
  ctx.beginPath(); ctx.arc(430, 500, 26, 0, Math.PI * 2); ctx.fill();

  // Painterly clouds: soft puff clusters, modest size, above the horizon
  for (let i = 0; i < 52; i++) {
    const cx0 = rnd() * W;
    const cy0 = 90 + rnd() * 330;
    const cw = 90 + rnd() * 240;
    const puffs = 5 + ((rnd() * 5) | 0);
    // shaded underside first
    ctx.fillStyle = 'rgba(196,212,234,0.55)';
    for (let k = 0; k < puffs; k++) {
      const px = cx0 + (k - puffs / 2) * cw / puffs + (rnd() - 0.5) * 20;
      ctx.beginPath();
      ctx.ellipse(px, cy0 + 10 + rnd() * 8, cw / puffs * 0.62, 16 + rnd() * 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // lit tops
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let k = 0; k < puffs; k++) {
      const px = cx0 + (k - puffs / 2) * cw / puffs + (rnd() - 0.5) * 20;
      const pr = cw / puffs * (0.55 + rnd() * 0.25);
      ctx.beginPath();
      ctx.ellipse(px, cy0 + rnd() * 10, pr, pr * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // flat-ish base line
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(cx0, cy0 + 16, cw * 0.52, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wispy wind curls
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W, y = 120 + rnd() * 300;
    ctx.beginPath();
    ctx.arc(x, y, 14 + rnd() * 22, rnd() * 3, rnd() * 3 + 3.5);
    ctx.stroke();
  }

  // paper tooth grain over the whole sky (handmade surface, not a gradient photo)
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(30,50,80,0.045)';
    ctx.fillRect(Math.random() * W, Math.random() * H, 2.4, 1.6);
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W, y = Math.random() * H * 0.55, r = 30 + Math.random() * 90;
    const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
    g2.addColorStop(0, 'rgba(255,255,255,0.05)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makePlainPaperTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2e7cf'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(120,95,60,0.05)' : 'rgba(255,252,240,0.09)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3 + Math.random() * 5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDeskTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const shades = ['#6e4b34', '#7a563c', '#65452f', '#75523a'];
  for (let row = 0; row < 8; row++) {
    ctx.fillStyle = shades[row % shades.length];
    ctx.fillRect(0, row * 64, 512, 64);
    ctx.fillStyle = 'rgba(30,18,10,0.55)';
    ctx.fillRect(0, row * 64, 512, 3);
  }
  ctx.strokeStyle = 'rgba(40,24,12,0.35)';
  for (let i = 0; i < 220; i++) {
    const y = Math.random() * 512;
    ctx.lineWidth = 1 + Math.random() * 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + (Math.random() - 0.5) * 8, 340, y + (Math.random() - 0.5) * 8, 512, y);
    ctx.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    ctx.strokeStyle = 'rgba(35,20,10,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y, 7 + Math.random() * 8, 4 + Math.random() * 5, 0.4, 0, Math.PI * 2); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function makeSoftBlobTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(20,14,8,0.55)');
  g.addColorStop(0.6, 'rgba(20,14,8,0.3)');
  g.addColorStop(1, 'rgba(20,14,8,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const softBlobTex = makeSoftBlobTexture();

// Felt/craft fabric texture: fibrous noise + soft patches + stitch dashes,
// used on trees, hills and bushes for the handmade diorama feel.
function makeFeltMaps(baseCol, patchCols) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const hc = document.createElement('canvas'); hc.width = S; hc.height = S;
  const hx = hc.getContext('2d');
  const rc = document.createElement('canvas'); rc.width = S; rc.height = S;
  const rx = rc.getContext('2d');
  ctx.fillStyle = baseCol; ctx.fillRect(0, 0, S, S);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
  rx.fillStyle = '#d2d2d2'; rx.fillRect(0, 0, S, S);
  // soft patch mottling
  for (let i = 0; i < 44; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 16 + Math.random() * 64;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, patchCols[i % patchCols.length]);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.14 + Math.random() * 0.18;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    const hg = hx.createRadialGradient(x, y, 0, x, y, r);
    hg.addColorStop(0, Math.random() > 0.5 ? 'rgba(200,200,200,0.25)' : 'rgba(70,70,70,0.25)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    hx.fillStyle = hg;
    hx.beginPath(); hx.arc(x, y, r, 0, Math.PI * 2); hx.fill();
  }
  ctx.globalAlpha = 1;
  // fiber fuzz: thousands of short strokes on color AND height
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const a = Math.random() * Math.PI * 2, l = 3 + Math.random() * 6;
    const light = Math.random() > 0.5;
    ctx.strokeStyle = light ? 'rgba(255,255,240,0.13)' : 'rgba(16,26,8,0.15)';
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    hx.strokeStyle = light ? 'rgba(215,215,215,0.4)' : 'rgba(45,45,45,0.4)';
    hx.lineWidth = 1.1;
    hx.beginPath(); hx.moveTo(x, y); hx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); hx.stroke();
  }
  // stitch dashes with needle holes
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * S, y = Math.random() * S, a = Math.random() * Math.PI;
    ctx.strokeStyle = 'rgba(28,38,18,0.4)'; ctx.lineWidth = 1.7; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(x, y, 8 + Math.random() * 18, a, a + 1.6); ctx.stroke();
    hx.strokeStyle = 'rgba(50,50,50,0.55)'; hx.lineWidth = 1.7; hx.setLineDash([5, 4]);
    hx.beginPath(); hx.arc(x, y, 8 + Math.random() * 18, a, a + 1.6); hx.stroke();
    ctx.setLineDash([]); hx.setLineDash([]);
  }
  // worn smoother patches (lower roughness)
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 14 + Math.random() * 36;
    const g = rx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(120,120,120,0.5)'); g.addColorStop(1, 'rgba(120,120,120,0)');
    rx.fillStyle = g;
    rx.beginPath(); rx.arc(x, y, r, 0, Math.PI * 2); rx.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return { map, normalMap: heightToNormalTexture(hc, 2.0), roughnessMap };
}
const feltLeafMaps = makeFeltMaps('#6f9c4c', ['#87b45e', '#5d8a3e', '#9cc468', '#7fae56']);
const feltBrownMaps = makeFeltMaps('#7a5638', ['#8a6644', '#66462c', '#977550']);
// Displace vertices by a position-hashed amount (duplicated verts stay welded)
function jitterGeometry(geo, amt) {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const f = 1 + ((h - Math.floor(h)) - 0.5) * 2 * amt;
    pos.setXYZ(i, x * f, y * f, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}
const feltLeafTex = feltLeafMaps.map;
const feltBrownTex = feltBrownMaps.map;
for (const t of [feltLeafMaps.map, feltLeafMaps.normalMap, feltLeafMaps.roughnessMap]) t.repeat.set(3, 3);
for (const t of [feltBrownMaps.map, feltBrownMaps.normalMap, feltBrownMaps.roughnessMap]) t.repeat.set(2, 2);

// Paper-cut cloud with ink outline (hangs on invisible strings over the book)
function makeCloudCutoutTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  const puffs = [
    [62, 78, 34], [104, 62, 42], [150, 58, 46], [194, 72, 36], [84, 86, 30], [172, 88, 32]
  ];
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of puffs) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillRect(40, 74, 176, 20);
  // soft blue-grey shading along the bottoms
  ctx.fillStyle = 'rgba(170,195,225,0.5)';
  for (const [x, y, r] of puffs) { ctx.beginPath(); ctx.arc(x, y + r * 0.35, r * 0.72, 0, Math.PI); ctx.fill(); }
  ctx.fillRect(40, 86, 176, 8);
  // ink outline on the top arcs
  ctx.strokeStyle = 'rgba(70,95,130,0.75)';
  ctx.lineWidth = 4;
  for (const [x, y, r] of puffs) {
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}



const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 450);
let camYaw = -0.45; // camera SW of the Prince, looking NE: castle lands upper-left, river right
let camPitch = 0.38;
let camDist = 18.0;
const camTarget = new THREE.Vector3(4.2, 1.8, 12); // starts on the Prince (trailX(12) ~= 4.2)


function updateCamera() {
  const cp = Math.cos(camPitch);
  camera.position.set(
    camTarget.x + Math.sin(camYaw) * cp * camDist,
    camTarget.y + Math.sin(camPitch) * camDist,
    camTarget.z + Math.cos(camYaw) * cp * camDist
  );
  camera.lookAt(camTarget);
}
// Demo: start directly in the gameplay framing behind the Prince
updateCamera();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
container.appendChild(renderer.domElement);

// ---- Procedural Hand-Drawn Town Map Texture (on the book page) ----
function makePaperTexture(scorchLevel = 0) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Aged paper base
  ctx.fillStyle = '#ede2cc';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle paper fibers
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(90,65,40,0.045)' : 'rgba(255,250,235,0.08)';
    ctx.fillRect(x, y, 3 + Math.random() * 6, 1.5);
  }

  // Hand-drawn Town Street Layout (only clean on early pages)
  ctx.save();
  ctx.strokeStyle = 'rgba(72, 54, 40, 0.55)';
  ctx.fillStyle = 'rgba(186, 166, 134, 0.45)';
  ctx.lineWidth = 4;

  // Main North-South Avenue
  ctx.fillRect(468, 80, 88, 880);
  ctx.strokeRect(468, 80, 88, 880);

  // East-West Market Street
  ctx.fillRect(100, 468, 824, 88);
  ctx.strokeRect(100, 468, 824, 88);

  // Central Town Square Plaza
  ctx.beginPath();
  ctx.arc(512, 512, 128, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 194, 158, 0.72)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.setLineDash([12, 8]);
  ctx.strokeStyle = 'rgba(84, 62, 44, 0.65)';
  ctx.stroke();
  ctx.setLineDash([]);

  // Hand-drawn stepping cobbles along main road
  ctx.fillStyle = 'rgba(148, 126, 98, 0.35)';
  for (let y = 110; y < 930; y += 34) {
    ctx.fillRect(482 + (y % 2) * 8, y, 22, 16);
    ctx.fillRect(516 - (y % 2) * 6, y + 6, 20, 14);
  }
  ctx.restore();

  // Spine crease shadow
  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0.0, 'rgba(65,44,26,0.26)');
  grad.addColorStop(0.08, 'rgba(65,44,26,0)');
  grad.addColorStop(0.47, 'rgba(65,44,26,0)');
  grad.addColorStop(0.5, 'rgba(32,20,12,0.38)');
  grad.addColorStop(0.53, 'rgba(65,44,26,0)');
  grad.addColorStop(0.92, 'rgba(65,44,26,0)');
  grad.addColorStop(1.0, 'rgba(65,44,26,0.26)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Progressive scorch / burn around the edges
  if (scorchLevel > 0) {
    const s = Math.min(1, scorchLevel / 6);
    const rg = ctx.createRadialGradient(512, 512, 460 - s * 280, 512, 512, 720);
    rg.addColorStop(0, 'rgba(40,20,10,0)');
    rg.addColorStop(0.65, `rgba(92,46,18,${0.34 * s})`);
    rg.addColorStop(1, `rgba(20,10,6,${0.92 * s})`);
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 1024, 1024);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyBackdropTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#4f4968');
  g.addColorStop(0.52, '#c8774d');
  g.addColorStop(1, '#f0c790');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Crayon sun
  ctx.beginPath();
  ctx.arc(640, 210, 74, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe29a';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.setLineDash([14, 9]);
  ctx.strokeStyle = '#d98a36';
  ctx.stroke();
  ctx.setLineDash([]);

  // Hand-cut clouds
  ctx.fillStyle = 'rgba(248, 238, 222, 0.88)';
  ctx.beginPath();
  ctx.roundRect(120, 110, 220, 48, 24);
  ctx.roundRect(380, 175, 160, 38, 19);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}



// ---- Dreamy Fairy-Tale Lighting (warm golden lantern + soft lavender moonlight) ----
const hemi = new THREE.HemisphereLight(0xffebd0, 0x3b2f52, 1.25);
scene.add(hemi);

const moon = new THREE.DirectionalLight(0xc2c8f0, 0.95); // sun by day, moon by night — follows the Prince
moon.position.set(-18, 26, 14);
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
moon.shadow.camera.left = -48;
moon.shadow.camera.right = 48;
moon.shadow.camera.top = 48;
moon.shadow.camera.bottom = -48;
moon.shadow.camera.near = 5;
moon.shadow.camera.far = 170;
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.03;
scene.add(moon);
scene.add(moon.target);

// Bounce fill — fake global illumination sky-bounce from the opposite side
const bounce = new THREE.DirectionalLight(0xfff3da, 0.4);
bounce.position.set(30, 18, -24);
scene.add(bounce);
scene.add(bounce.target);

// Image-based ambience (soft sky reflections in the paper PBR materials)
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

// (The giant real-life candle was removed at the player's request.)

// ---- Giant Wooden Desk ----
const deskTex = makeDeskTexture();
const desk = new THREE.Mesh(
  new THREE.BoxGeometry(178, 4, 136),
  new THREE.MeshStandardMaterial({ map: deskTex, bumpMap: deskTex, bumpScale: 0.5, color: 0xcbb59a, roughness: 0.9 })
);
desk.position.y = -2.6;
desk.receiveShadow = true;
scene.add(desk);

// ---- COLOSSAL 3D Open Handmade Book (140 × 100 units!) ----
const bookGroup = new THREE.Group();
scene.add(bookGroup);

const coverMat = new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.88 });
const cover = new THREE.Mesh(new THREE.BoxGeometry(148.0, 1.2, 108.0), coverMat);
cover.position.y = -0.45;
cover.receiveShadow = true;
cover.castShadow = true;
bookGroup.add(cover);

const pageMat = new THREE.MeshStandardMaterial({
  map: makePlainPaperTexture(), // plain aged paper margin; the painted grounds sit on top
  roughness: 0.94,
  metalness: 0.0
});
const pageSurface = new THREE.Mesh(new THREE.BoxGeometry(140.0, 0.7, 100.0), pageMat);
pageSurface.position.y = 0.25;
pageSurface.receiveShadow = true;
pageSurface.castShadow = true;
bookGroup.add(pageSurface);

// Progressive ground scorch — fades in as the world decays (World State: scorch)
function makeScorchTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 46; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * 210;
    const x = 256 + Math.cos(angle) * dist;
    const y = 256 + Math.sin(angle) * dist;
    const r = 30 + Math.random() * 85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(18, 10, 6, 0.55)');
    g.addColorStop(1, 'rgba(18, 10, 6, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// ---- TWO COMPOSED SCENES (same full map, layered together) ----
// Scene A (town) is on top. Scene B (witch's forest) sits masked beneath it,
// invisible until the NPC interaction removes the mask behind the camera.
const sceneTownGroup = new THREE.Group();
sceneTownGroup.name = 'sceneA-town';
bookGroup.add(sceneTownGroup);
const sceneForestGroup = new THREE.Group();
sceneForestGroup.name = 'sceneB-forest-masked';
sceneForestGroup.visible = false; // THE MASK — hidden under Scene A
bookGroup.add(sceneForestGroup);

// The reusable transition controller for this chapter's scene pair
sceneTransition = createSceneTransition({ groupA: sceneTownGroup, groupB: sceneForestGroup, tracking: 'pixels', pixelHeight: 120 });
window.__cinderfallTransition = sceneTransition; // debug: check flippedCount/progress in the console

// SHARED BASE: the whole page buried in snow (both scenes sit on this)
function makeSnowGroundTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e9eef6';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 14 + Math.random() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = i % 3 === 0 ? 'rgba(178,196,222,0.30)' : i % 3 === 1 ? 'rgba(255,255,255,0.35)' : 'rgba(150,168,200,0.20)';
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sparkle grains + faint ink hatch buried under the snow
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(140,160,192,0.25)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 5);
  return tex;
}
// Feathered tile edges: SQUARE falloff by distance-to-edge (alphaMap reads
// the green channel, so the fade is encoded as greyscale). Opaque across most
// of each tile, dissolving only at the borders so flipped neighbours blend
// seamlessly instead of cutting a crisp grid line.
const tileFeatherTex = (() => {
  const S = 256;
  const fc = document.createElement('canvas'); fc.width = S; fc.height = S;
  const fx = fc.getContext('2d');
  const img = fx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = Math.min(x, S - 1 - x) / S; // 0 at edge -> 0.5 at centre
      const dy = Math.min(y, S - 1 - y) / S;
      const d = Math.min(dx, dy) * 2; // 0..1
      const tt = Math.min(1, d / 0.45);
      const a = tt * tt * (3 - 2 * tt);
      const v = Math.round(a * 255);
      const i = (y * S + x) * 4;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
  }
  fx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(fc);
  t.channel = 1; // sampled from the per-tile uv1 attribute
  return t;
})();
// Trail discs are round, so THEY get the radial fade (also greyscale-encoded).
const trailFeatherTex = (() => {
  const fc = document.createElement('canvas'); fc.width = 256; fc.height = 256;
  const fx = fc.getContext('2d');
  const fg = fx.createRadialGradient(128, 128, 20, 128, 128, 128);
  fg.addColorStop(0, '#ffffff');
  fg.addColorStop(0.55, '#ffffff');
  fg.addColorStop(1, '#000000');
  fx.fillStyle = fg; fx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(fc);
  t.channel = 0;
  return t;
})();

// Tiled grounds: each tile flips WHOLE when it has been behind the camera.
// One shared material + one texture per layer; per-tile UV subrects.
function makeTiledGround(mat, y, isForest, parent, baseRX = 1, baseRY = 1) {
  const W = 132, D = 94, tw = W / GROUND_COLS, th = D / GROUND_ROWS;
  const baseGeo = new THREE.PlaneGeometry(tw + 0.5, th + 0.5);
  for (let r = 0; r < GROUND_ROWS; r++) {
    if (!isForest) townTileItems[r] = townTileItems[r] || [];
    for (let c = 0; c < GROUND_COLS; c++) {
      const geo = baseGeo.clone();
      geo.setAttribute('uv1', geo.getAttribute('uv').clone()); // 0..1 per tile (feather)
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i,
          uv.getX(i) * baseRX / GROUND_COLS + c * baseRX / GROUND_COLS,
          uv.getY(i) * baseRY / GROUND_ROWS + (GROUND_ROWS - 1 - r) * baseRY / GROUND_ROWS);
      }
      const tile = new THREE.Mesh(geo, mat);
      tile.rotation.x = -Math.PI / 2;
      const x = -66 + tw * (c + 0.5), z = -47 + th * (r + 0.5);
      tile.position.set(x, y, z);
      tile.receiveShadow = true;
      tile.renderOrder = isForest ? 2 : 1; // painter-ordered feather blends
      parent.add(tile);
      const item = registerFlip(tile, x, z, isForest, Math.hypot(tw, th) / 2);
      if (!isForest) townTileItems[r][c] = item;
    }
  }
}

// Scene A ground: painted sunny town map (solid, bright)
const townGroundTex = makeTownGroundTexture();
townGroundTex.anisotropy = 16;
makeTiledGround(new THREE.MeshStandardMaterial({ map: townGroundTex, bumpMap: townGroundTex, bumpScale: 0.18, roughness: 0.96 }), 0.625, false, sceneTownGroup);

// Dark forest floor underlay
function makeForestFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#292038';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const r = 8 + Math.random() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = i % 3 === 0 ? 'rgba(52,64,44,0.5)' : i % 3 === 1 ? 'rgba(62,48,86,0.5)' : 'rgba(24,18,36,0.55)';
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(12,9,20,0.35)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 3 + Math.random() * 5, y + Math.random() * 3);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
// Scene B ground: painted midnight forest floor, snow-dusted (ONE layer per
// tile, paired 1:1 with the town tile above/below it — flips as a fine pair)
const forestGroundTex = makeForestGroundTexture();
forestGroundTex.anisotropy = 16;
makeTiledGround(new THREE.MeshStandardMaterial({ map: forestGroundTex, bumpMap: forestGroundTex, bumpScale: 0.15, roughness: 0.96, color: 0xe9eff7 }), 0.64, true, sceneForestGroup);

// Neutral underlay beneath the feathered tiles: gaps at blend borders read
// as shadowed ground instead of holes.
{
  const underlay = new THREE.Mesh(
    new THREE.PlaneGeometry(132.5, 94.5),
    new THREE.MeshStandardMaterial({ map: townGroundTex, roughness: 1 }));
  underlay.rotation.x = -Math.PI / 2;
  underlay.position.y = 0.6;
  underlay.receiveShadow = true;
  bookGroup.add(underlay);
}

// Scorch overlays ride with their scene (kept at 0 in Chapter I)
const scorchTex = makeScorchTexture();
const townScorchMat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false });
const townScorch = new THREE.Mesh(new THREE.PlaneGeometry(132, 94), townScorchMat);
townScorch.rotation.x = -Math.PI / 2;
townScorch.position.set(0, 0.66, 0);
townScorch.renderOrder = 2;
sceneTownGroup.add(townScorch); // unregistered on purpose: an invisible full-map plane must never enter the pixel pass
const forestScorchMat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false });
const forestScorch = new THREE.Mesh(new THREE.PlaneGeometry(132, 94), forestScorchMat);
forestScorch.rotation.x = -Math.PI / 2;
forestScorch.position.set(0, 0.66, 0);
forestScorch.renderOrder = 2;
sceneForestGroup.add(forestScorch);

// Animated front flap that swings open during the Opening Animation
const flapPivot = new THREE.Group();
flapPivot.position.set(-70.0, 0.75, 0);
const flapMesh = new THREE.Mesh(
  new THREE.BoxGeometry(140.0, 0.4, 102.0),
  new THREE.MeshStandardMaterial({ color: 0x6f4a32, roughness: 0.86 })
);
flapMesh.position.set(70.0, 0, 0);
flapMesh.castShadow = true;
flapPivot.add(flapMesh);
flapPivot.visible = false; // demo starts inside the book — no flap animation
bookGroup.add(flapPivot);

// Masking tape strips holding the corners of the colossal book
const tapeMat = new THREE.MeshStandardMaterial({
  color: 0xf0e1be,
  roughness: 0.78,
  transparent: true,
  opacity: 0.86
});
for (const [x, z, r] of [[-65, -45, -0.45], [65, -45, 0.45], [-65, 45, 0.4], [65, 45, -0.4]]) {
  const tape = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.05, 2.8), tapeMat);
  tape.position.set(x, 0.62, z);
  tape.rotation.y = r;
  bookGroup.add(tape);
}

// ---- Page Containers (I -> VII) ----
const pageGroups = [];
for (let i = 1; i <= 7; i++) {
  const g = new THREE.Group();
  g.visible = i === 1;
  bookGroup.add(g);
  pageGroups.push(g);
}

// ---- ACTUAL 3D HAND-PAINTED FAIRY-TALE TWILIGHT SKY DOME + HANGING STARS & SUN ----
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(185, 32, 20),
  new THREE.MeshBasicMaterial({
    map: makeSkyTexture(), // sunny day dome; skyTint darkens it to midnight in Scene B
    side: THREE.BackSide,
    fog: false
  })
);
scene.add(skyDome);

const hangingItems = [];
const stringMat = new THREE.LineBasicMaterial({ color: 0xe6d9be, transparent: true, opacity: 0.72 });

function makePaperStarTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8df8c';
  ctx.strokeStyle = '#382a20';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 52 : 22;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = 64 + Math.cos(a) * r;
    const y = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const starTex = makePaperStarTexture();
const starSpots = [
  [-48, 36, -30], [-22, 42, -45], [10, 38, -50], [34, 44, -28],
  [52, 34, -12], [-38, 40, 14], [26, 39, 18], [-8, 46, -15],
  [44, 45, -48], [-55, 33, -8]
];
for (const [sx, sy, sz] of starSpots) {
  const topY = 95;
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(sx, topY, sz),
    new THREE.Vector3(sx, sy, sz)
  ]);
  scene.add(new THREE.Line(lineGeo, stringMat));

  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true }));
  star.position.set(sx, sy, sz);
  const szScale = 4.2 + Math.random() * 2.4;
  star.scale.set(szScale, szScale, 1);
  scene.add(star);
  hangingItems.push({ obj: star, baseX: sx, baseY: sy, phase: Math.random() * Math.PI * 2, amp: 0.7 });
}

// Hand-drawn Cardboard Sun hanging on a string
const sunTop = new THREE.Vector3(20, 100, -62);
const sunPos = new THREE.Vector3(20, 44, -62);
scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([sunTop, sunPos]), stringMat));
const sunCanvas = document.createElement('canvas');
sunCanvas.width = 256; sunCanvas.height = 256;
const sctx = sunCanvas.getContext('2d');
sctx.fillStyle = '#f8cb5e';
sctx.strokeStyle = '#6e3f1f';
sctx.lineWidth = 10;
sctx.beginPath();
sctx.arc(128, 128, 86, 0, Math.PI * 2);
sctx.fill();
sctx.setLineDash([16, 10]);
sctx.stroke();
const sunTex = new THREE.CanvasTexture(sunCanvas);
sunTex.colorSpace = THREE.SRGBColorSpace;
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true }));
sunSprite.position.copy(sunPos);
sunSprite.scale.set(21, 21, 1);
scene.add(sunSprite);
hangingItems.push({ obj: sunSprite, baseX: 20, baseY: 44, phase: 0, amp: 0.45, isSun: true });

const p1 = pageGroups[0];

// ---- Corrugated Cardboard Texture (imperfect, kid-crafted!) ----
function makeCardboardTexture(baseHex = '#b9936c') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Corrugated vertical ribs
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(60,36,18,0.09)' : 'rgba(255,240,210,0.06)';
    ctx.fillRect(x, 0, 4, 256);
  }
  // Crayon scribble smudges (kid-made imperfections)
  ctx.strokeStyle = 'rgba(42,30,22,0.18)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.random() * 256, Math.random() * 256);
    ctx.lineTo(Math.random() * 256, Math.random() * 256);
    ctx.stroke();
  }
  // Tiny masking tape patch
  ctx.fillStyle = 'rgba(244, 232, 200, 0.72)';
  ctx.save();
  ctx.translate(60, 44);
  ctx.rotate(-0.2);
  ctx.fillRect(-30, -10, 60, 20);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const cardboardTex = makeCardboardTexture('#b9936c');
const roofTexA = makeCardboardTexture('#8b453c');
const roofTexB = makeCardboardTexture('#544d63');

// ---- SOLID ASSEMBLED HOUSES (no folding, no pop-up animation) ----
// Every house is ONE coherent model: foundation skirt + wall body + seated
// roof + integrated chimney/porch/wing, built from tiny parts then merged.
// A seeded generator with six archetypes + randomized details means no two
// houses are alike — neighbours never repeat the same model.
const houseRoofTexA = makeInkRoofTexture();
const houseRoofTexB = makeInkRoofTexture();
for (const t of [houseRoofTexA, houseRoofTexB]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
function rngFor(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const _tintCache = new Map();
function woodTint(base, tint) {
  const key = base + tint;
  if (!_tintCache.has(key)) {
    const m = partMats[base].clone();
    m.color.set(tint);
    _tintCache.set(key, m);
  }
  return _tintCache.get(key);
}
// Gable roof prism (ridge along X, slopes facing ±Z) as one seated solid.
function gableRoofGeo(w, d, roofH, over) {
  const hw = w / 2 + over, hd = d / 2 + over;
  const A = [-hw, 0, -hd], B = [hw, 0, -hd], C = [hw, roofH, 0], D = [-hw, roofH, 0];
  const E = [hw, 0, hd], F = [-hw, 0, hd];
  const tris = [
    // back slope, front slope, two gable triangles, underside
    A, B, C, A, C, D,
    E, F, D, E, D, C,
    B, E, C,
    F, A, D,
    A, F, E, A, E, B
  ];
  const pos = [], uv = [];
  for (const v of tris) {
    pos.push(v[0], v[1], v[2]);
    uv.push((v[0] + hw) / (2 * hw) * 2, (v[2] + hd) / (2 * hd) + v[1] / Math.max(roofH, 0.01));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}
function addGableRoof(g, w, d, roofH, baseY, cx, cz, mat, rng) {
  const over = 0.42;
  const roof = new THREE.Mesh(gableRoofGeo(w, d, roofH, over), mat);
  roof.position.set(cx, baseY, cz);
  roof.castShadow = true; roof.receiveShadow = true;
  g.add(roof);
  const hd = d / 2 + over;
  // ridge beam seated on the apex
  partBox(g, w + over * 2 + 0.25, 0.2, 0.3, partMats.darkWood, cx, baseY + roofH + 0.03, cz);
  // seam battens nailed across each slope (seated ON the slope surface)
  const slopeA = Math.atan2(roofH, hd);
  for (const sgn of [-1, 1]) {
    for (const t of [0.28, 0.52, 0.76]) {
      partBox(g, w + over * 2 - 0.15, 0.09, 0.24, partMats.darkWood,
        cx, baseY + roofH * t + 0.1, cz + sgn * hd * (1 - t),
        sgn * slopeA, 0, (rng() - 0.5) * 0.02);
    }
    // eave fascia board
    partBox(g, w + over * 2 + 0.1, 0.24, 0.08, partMats.darkWood, cx, baseY + 0.02, cz + sgn * (hd + 0.02));
  }
  return { peakY: baseY + roofH, hd };
}

const WALL_TINTS = ['#ffffff', '#f3e0c2', '#e8d5b5', '#dfe6d8', '#f0e2cc', '#e6dcc4', '#f6ecd8', '#e8cfae'];
const ROOF_TINTS = ['#cf9a72', '#9aa3b5', '#c08a5e', '#767b8c', '#b5533c', '#8f97a6'];
let houseGenIdx = 0;

function addHouse(x, z, w, h, d, opts = {}) {
  const seed = opts.seed !== undefined ? opts.seed : 1000 + (houseGenIdx++) * 131;
  const rng = rngFor(seed);
  const variant = opts.variant || 'cottage';
  const isWitch = !!opts.isWitch;
  const isForest = !!opts.isWitch || opts.zone === 'forest';
  const wallTint = opts.wallTint || (isWitch ? '#8d7f6e' : WALL_TINTS[(seed >> 3) % WALL_TINTS.length]);
  const roofTint = opts.roofTint || ROOF_TINTS[(seed >> 5) % ROOF_TINTS.length];
  const wallMat = woodTint(rng() > 0.4 ? 'midWood' : 'lightWood', wallTint);
  const trimMat = woodTint('darkWood', isWitch ? '#9a8d7c' : '#ffffff');
  const roofMat = new THREE.MeshStandardMaterial({
    map: seed % 2 ? houseRoofTexA : houseRoofTexB, color: roofTint,
    bumpMap: seed % 2 ? houseRoofTexA : houseRoofTexB, bumpScale: 0.45,
    roughness: 0.88, metalness: 0.08, side: THREE.DoubleSide
  });
  const g = new THREE.Group();
  const fondH = 0.5;

  let bodyH, roofH;
  if (variant === 'bell') { bodyH = h * 0.68; roofH = h * 0.3; }
  else if (isWitch) { bodyH = h * 0.58; roofH = h * 0.42; }
  else if (variant === 'shed') { bodyH = h * 0.7; roofH = 0; }
  else if (variant === 'tall') { bodyH = h * 0.82; roofH = h * 0.3; }
  else { bodyH = h * 0.66; roofH = h * 0.3; }
  const bodyTop = fondH + bodyH;

  // Foundation skirt + wall body + corner battens + eave trim
  partBox(g, w + 0.3, fondH, d + 0.3, partMats.stoneDark, 0, fondH / 2, 0);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d), wallMat);
  body.position.y = fondH + bodyH / 2;
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    partBox(g, 0.2, bodyH, 0.2, trimMat, sx * (w / 2 + 0.03), fondH + bodyH / 2, sz * (d / 2 + 0.03));
  }
  partBox(g, w + 0.16, 0.17, 0.1, trimMat, 0, bodyTop - 0.16, d / 2 + 0.04);
  partBox(g, w + 0.16, 0.17, 0.1, trimMat, 0, bodyTop - 0.16, -(d / 2 + 0.04));
  partBox(g, w + 0.2, 0.14, 0.12, trimMat, 0, fondH + 0.1, d / 2 + 0.05); // water table

  const doorX = (rng() > 0.5 ? 1 : -1) * w * 0.26;
  const doorH = Math.min(2.45, bodyH * 0.66);
  const winLit = rng() > 0.45;

  if (variant === 'bell') {
    // Bell chamber: cornice, seated pyramid cap, dark openings with bells
    partBox(g, w + 0.55, 0.38, d + 0.55, trimMat, 0, bodyTop + 0.12, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 * 1.16, roofH, 4), roofMat);
    cone.rotation.y = Math.PI / 4;
    cone.position.y = bodyTop + 0.3 + roofH / 2;
    cone.castShadow = true;
    g.add(cone);
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.1, 6), partMats.iron);
    spike.position.y = bodyTop + 0.3 + roofH + 0.4;
    g.add(spike);
    const bronze = new THREE.MeshStandardMaterial({ color: 0x9a7a3c, metalness: 0.7, roughness: 0.45 });
    function bellOpening(ry) {
      const bg = new THREE.Group();
      bg.rotation.y = ry;
      const dark = partBox(bg, 1.8, 2.2, 0.1, new THREE.MeshBasicMaterial({ color: 0x171008 }), 0, 0, 0, 0, 0, 0, false);
      dark.position.z = d / 2 + 0.02;
      partBox(bg, 2.0, 0.2, 0.14, trimMat, 0, 1.18, d / 2 + 0.06); // lintel
      const beam = partBox(bg, 1.7, 0.2, 0.22, partMats.darkWood, 0, 0.92, d / 2 + 0.14);
      beam.castShadow = false;
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.64, 1.0, 10), bronze);
      bell.position.set(0, 0.3, d / 2 + 0.14);
      bg.add(bell);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bronze);
      knob.position.set(0, -0.28, d / 2 + 0.14);
      bg.add(knob);
      bg.position.y = bodyTop - 1.75;
      g.add(bg);
    }
    bellOpening(0);
    bellOpening(Math.PI);
    // stacked small windows down the front + a plain tall door
    for (const wy of [0.62, 0.36]) {
      const win = windowUnit(g, 0.95, 1.15, { lit: wy > 0.5, shutters: false });
      win.position.set(0, fondH + bodyH * wy, d / 2 + 0.06);
    }
    const door = doorUnit(g, 1.5, 2.7);
    door.position.set(0, fondH + 1.35, d / 2 + 0.06);
  } else if (variant === 'shed') {
    // Single-slope roof panel, high at the back — side triangles fill the gap
    const drop = (d + 0.8) * Math.tan(0.3);
    const triShape = new THREE.Shape();
    triShape.moveTo(-d / 2 - 0.1, 0); triShape.lineTo(d / 2 + 0.1, 0); triShape.lineTo(-d / 2 - 0.1, drop);
    triShape.closePath();
    for (const sx of [-1, 1]) {
      const triMatDS = wallMat.clone(); triMatDS.side = THREE.DoubleSide;
      const tri = new THREE.Mesh(new THREE.ShapeGeometry(triShape), triMatDS);
      tri.rotation.y = -Math.PI / 2;
      tri.position.set(sx * w / 2, bodyTop, 0);
      tri.castShadow = true;
      g.add(tri);
    }
    const panel = partBox(g, w + 0.65, 0.12, d + 0.85, roofMat, 0, bodyTop + 0.14 + drop / 2, 0, 0.3, 0, 0);
    panel.castShadow = true;
    for (const t of [0.3, 0.62]) {
      const bz = (0.5 - t) * (d + 0.8); // along the slope, back(high) -> front(low)
      partBox(g, w + 0.5, 0.09, 0.22, partMats.darkWood, 0,
        bodyTop + 0.24 + drop / 2 - bz * Math.sin(0.3), bz, 0.3, 0, 0);
    }
    partBox(g, w + 0.7, 0.18, 0.28, partMats.darkWood, 0, bodyTop + 0.18 + drop, -(d / 2 + 0.35));
    const door = doorUnit(g, 1.25, doorH);
    door.position.set(doorX, fondH + doorH / 2, d / 2 + 0.05);
    const win = windowUnit(g, 1.2, 1.35, { lit: winLit, shutters: true });
    win.position.set(-doorX * 1.15, fondH + bodyH * 0.6, d / 2 + 0.06);
  } else {
    // Standard gable-roofed variants (cottage / tall / porch / wing / witch)
    const { peakY } = addGableRoof(g, w, d, roofH, bodyTop, 0, 0, roofMat, rng);
    // Chimney seated through the back slope near the ridge
    if (!(isWitch)) {
      const chH = 1.4 + rng() * 0.5;
      const chim = stoneChimney(0.8, chH, 0.8);
      const czOff = -(d * 0.16);
      const slopeY = bodyTop + roofH * (1 - Math.abs(czOff) / (d / 2 + 0.42));
      chim.position.set((rng() - 0.5) * w * 0.5, slopeY - 0.55, czOff);
      chim.rotation.z = (rng() - 0.5) * 0.06;
      g.add(chim);
    }
    // Front door + windows (layout varies by seed)
    const door = doorUnit(g, 1.25, doorH);
    door.position.set(doorX, fondH + doorH / 2, d / 2 + 0.05);
    const win1 = windowUnit(g, 1.2, 1.4, { lit: winLit, shutters: rng() > 0.35 });
    win1.position.set(-doorX * 1.18, fondH + bodyH * 0.6, d / 2 + 0.06);
    if (variant === 'tall') {
      const win2 = windowUnit(g, 1.05, 1.25, { lit: !winLit, shutters: true });
      win2.position.set(doorX * 0.85, fondH + bodyH * 0.82, d / 2 + 0.06);
      const win3 = windowUnit(g, 1.0, 1.2, { lit: false, shutters: false });
      win3.position.set(-doorX * 0.4, fondH + bodyH * 0.38, d / 2 + 0.06);
    } else if (w > 5.6) {
      const win2 = windowUnit(g, 1.05, 1.25, { lit: !winLit, shutters: rng() > 0.5 });
      win2.position.set(doorX * 1.55, fondH + bodyH * 0.62, d / 2 + 0.06);
    }
    // Side window on the +X gable wall
    const sideWin = windowUnit(g, 1.1, 1.3, { lit: rng() > 0.5, shutters: rng() > 0.4 });
    sideWin.rotation.y = Math.PI / 2;
    sideWin.position.set(w / 2 + 0.06, fondH + bodyH * 0.6, 0);
    // Gable attic vent on the -X end
    const vent = windowUnit(g, 0.75, 0.85, { lit: false, shutters: false });
    vent.rotation.y = -Math.PI / 2;
    vent.position.set(-(w / 2) - 0.06, bodyTop + roofH * 0.32, 0);

    if (variant === 'porch' || (variant === 'cottage' && rng() > 0.55)) {
      // Porch: slab + two posts that truly meet the sloped porch roof
      const pw2 = 2.9;
      partBox(g, pw2 + 0.2, 0.16, 1.8, partMats.stoneDark, doorX, fondH + 0.04, d / 2 + 0.9);
      for (const px of [doorX - pw2 / 2 + 0.18, doorX + pw2 / 2 - 0.18]) {
        partBox(g, 0.17, 2.55, 0.17, trimMat, px, fondH + 1.3, d / 2 + 1.62);
        partBox(g, 0.13, 0.85, 0.13, trimMat, px, fondH + 2.35, d / 2 + 1.3, 0.72, 0, 0); // knee brace to wall
      }
      const proof = partBox(g, pw2 + 0.4, 0.09, 2.0, roofMat, doorX, fondH + 2.82, d / 2 + 0.92, 0.42, 0, 0);
      proof.castShadow = true;
    }
    if (variant === 'wing') {
      // L-wing: attached body sharing the main wall — own lower gable roof
      const side = rng() > 0.5 ? 1 : -1;
      const ww = w * 0.52, wd = d * 0.62, wh = bodyH * 0.6;
      const wx = side * (w / 2 + ww / 2 - 0.12);
      const wz = -(d - wd) / 2 + 0.25;
      partBox(g, ww + 0.25, fondH, wd + 0.25, partMats.stoneDark, wx, fondH / 2, wz);
      const wbody = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat);
      wbody.position.set(wx, fondH + wh / 2, wz);
      wbody.castShadow = true; wbody.receiveShadow = true;
      g.add(wbody);
      const wroof = new THREE.Mesh(gableRoofGeo(wd, ww, roofH * 0.62, 0.35), roofMat);
      wroof.rotation.y = Math.PI / 2;
      wroof.position.set(wx, fondH + wh, wz);
      wroof.castShadow = true;
      g.add(wroof);
      const wwin = windowUnit(g, 1.0, 1.15, { lit: rng() > 0.5, shutters: true });
      wwin.position.set(wx, fondH + wh * 0.55, wz + wd / 2 + 0.06);
    }
    // Seeded scrap dressing: patch plates + a leaning plank (never floating)
    if (rng() > 0.25) {
      patchPlate(g, 1.0 + rng() * 0.5, 0.7 + rng() * 0.4, partMats.rust,
        -w * 0.36 + rng() * w * 0.1, fondH + bodyH * (0.25 + rng() * 0.2), d / 2 + 0.07, (rng() - 0.5) * 0.25);
    }
    if (rng() > 0.5) {
      patchPlate(g, 0.8 + rng() * 0.4, 0.6, partMats.teal,
        w * 0.34, fondH + bodyH * (0.3 + rng() * 0.25), d / 2 + 0.07, (rng() - 0.5) * 0.3);
    }
    if (rng() > 0.45) {
      partBox(g, 0.34, 1.7, 0.09, trimMat, w / 2 - 0.5, fondH + 0.8, d / 2 + 0.22, 0.24, 0, 0.1);
    }
  }

  mergePartsByMaterial(g); // one solid model, a handful of draw calls
  const root = new THREE.Group();
  root.add(g);
  // Face the nearest street
  let rotY = opts.rotY;
  if (rotY === undefined) {
    if (z < -28) rotY = 0;
    else if (z > 34) rotY = Math.PI;
    else if (x > 6) rotY = -Math.PI / 2;
    else if (x < -6) rotY = Math.PI / 2;
    else rotY = 0;
    rotY += (rng() - 0.5) * 0.14;
  }
  root.position.set(x, 0.56, z);
  root.rotation.y = rotY;
  const parentGroup = isForest ? sceneForestGroup : sceneTownGroup;
  parentGroup.add(root);
  const sphere = new THREE.Sphere(new THREE.Vector3(x, 0.56 + (bodyTop + roofH) * 0.5, z),
    Math.hypot(w, d, bodyTop + roofH) / 2 + 1.2);
  const flipItem = registerFlip(root, x, z, isForest, Math.max(w, d) * 0.85, false, sphere);
  if (!isForest || isWitch) colliders.push({ x, z, r: Math.max(w, d) * 0.62 + (variant === 'wing' ? 1.2 : 0) });
  // Soft contact-shadow blob grounds the house
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ map: softBlobTex, transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.09, 0);
  blob.scale.set(w * 1.3, d * 1.05, 1);
  blob.renderOrder = 1;
  root.add(blob);
  blob.userData._transitionItemOwner = flipItem;
  return { pivot: root, x, z, w, d, isHouse: true, isWitch, flipItem, mats: [] };
}

// ---- THE TOWN — placed to the hand-drawn streets & plaza, archetypes cycle
// so no two neighbouring houses share a model (plus seeded detail variety) ----
const TOWN_HOUSES = [
  [-20.0, -16.0, 5.2, 5.0, 4.4], [-30.0, -24.0, 4.8, 4.4, 4.0], [-31.0, -6.0, 4.6, 4.2, 4.0],
  [20.0, -16.0, 5.4, 5.6, 4.4], [30.0, -24.0, 4.6, 4.2, 3.8], [31.0, -6.0, 4.8, 4.6, 4.2],
  [-14.0, -32.0, 5.0, 4.6, 4.2], [14.0, -32.0, 5.0, 4.8, 4.2],
  [-20.0, 8.0, 5.0, 4.8, 4.2], [25.0, 8.0, 5.2, 5.0, 4.4],
  [-30.0, 18.0, 4.8, 4.6, 4.0], [30.0, 18.0, 4.8, 4.4, 4.0],
  [-19.0, 30.0, 5.2, 5.0, 4.4], [24.0, 30.0, 5.0, 4.8, 4.2],
  [-14.0, 40.0, 4.8, 4.4, 4.0], [22.0, 40.0, 4.8, 4.4, 4.0]
];
const HOUSE_ARCHETYPES = ['cottage', 'wing', 'porch', 'tall', 'shed', 'cottage', 'porch', 'tall'];
TOWN_HOUSES.forEach(([hx, hz, hw, hh, hd], i) => {
  addHouse(hx, hz, hw, hh, hd, {
    variant: HOUSE_ARCHETYPES[i % HOUSE_ARCHETYPES.length],
    seed: 700 + i * 297,
    roofTint: ROOF_TINTS[i % ROOF_TINTS.length]
  });
});
// Bell Tower landmark on the main avenue — the NPC waits just beyond it
addHouse(0.0, -36.0, 5.4, 12.5, 5.4, { variant: 'bell', seed: 4242, roofTint: '#6d7688', rotY: 0.05 });

// ---- THE WITCH'S HOUSE (deep in the forest, south clearing) ----
// Big, crooked, scorched — its front (+z local) rotated to face the town gate.
const witchEntry = addHouse(2.0, 41.0, 6.4, 6.4, 5.6, {
  zone: 'forest',
  isWitch: true,
  variant: 'witch',
  wallTint: '#8d7f6e',
  roofTint: '#54483e',
  rotY: Math.PI - 0.22 // crooked, never quite square to the path
});
// Eerie glowing diamond windows on the witch's front wall (dim amber in A, sickly green in B)
const witchGlowMat = new THREE.MeshStandardMaterial({
  color: 0x3a2c18,
  emissive: 0xffb85c,
  emissiveIntensity: 0.35,
  roughness: 0.6
});
const witchWins = [];
for (const wx of [-1.9, 1.9]) {
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), witchGlowMat);
  win.position.set(wx, 2.7, 2.86);
  win.rotation.z = Math.PI / 4;
  witchEntry.pivot.add(win);
  witchWins.push(win);
}
// Crooked rear chimney: stacked stone courses, leaning like everything here
const chimney = stoneChimney(1.1, 3.4, 1.1);
chimney.position.set(2.0, 5.3, -0.8);
chimney.rotation.z = 0.15;
witchEntry.pivot.add(chimney);
// Windows & chimney are part of the one solid house model now
witchEntry.pivot.traverse((o) => { o.userData._transitionItemOwner = witchEntry.flipItem; });

// Crooked fence around the witch's clearing (gap where the path arrives)
const fenceMat = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.95 });
const fenceGroup = new THREE.Group();
const fencePosts = [];
for (let i = 0; i < 26; i++) {
  const a = (i / 26) * Math.PI * 2;
  const fx = 2 + Math.cos(a) * 13.5;
  const fz = 40 + Math.sin(a) * 8.5;
  if (Math.abs(fx - 0) < 3.2 && fz < 40) continue; // path gap on the north side
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.3 + Math.random() * 0.5, 0.16), fenceMat);
  post.position.set(fx, 0.62 + 1.1, fz);
  post.rotation.set((Math.random() - 0.5) * 0.22, -a, (Math.random() - 0.5) * 0.3);
  post.castShadow = true;
  fenceGroup.add(post);
  fencePosts.push([fx, fz]);
  colliders.push({ x: fx, z: fz, r: 0.5 });
}
// Rails strung between neighbouring posts (two heights, slightly sagging)
for (let i = 0; i < fencePosts.length - 1; i++) {
  const [x1, z1] = fencePosts[i], [x2, z2] = fencePosts[i + 1];
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len > 6.5) continue; // broken stretch at the path gap
  for (const ry of [1.25, 1.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, len), fenceMat);
    rail.position.set((x1 + x2) / 2, 0.62 + ry, (z1 + z2) / 2);
    rail.rotation.y = Math.atan2(dx, dz);
    rail.rotation.x = (Math.random() - 0.5) * 0.05;
    rail.castShadow = true;
    fenceGroup.add(rail);
  }
}
mergePartsByMaterial(fenceGroup);
sceneForestGroup.add(fenceGroup);
registerFlip(fenceGroup, 2, 40, true, 14);

// Clustered mushrooms along the forest paths (handmade, slightly wrong colours)
const mushroomCapMat = new THREE.MeshStandardMaterial({ color: 0xb9a3d9, roughness: 0.85 });
const mushroomStemMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.9 });
const mushroomSpots = [[-6, 16], [7, 20], [-9, 26], [5, 30], [-5, 35], [9, 36], [-11, 33], [13, 24], [-14, 20], [4, 12]];
for (const [mx, mz] of mushroomSpots) {
  const mg = new THREE.Group();
  const n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const s = 0.5 + Math.random() * 0.7;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.22 * s, 0.8 * s, 7), mushroomStemMat);
    stem.position.set((Math.random() - 0.5) * 1.4, 0.4 * s, (Math.random() - 0.5) * 1.4);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mushroomCapMat);
    cap.position.set(stem.position.x, 0.78 * s, stem.position.z);
    cap.castShadow = true;
    mg.add(stem, cap);
  }
  mg.position.set(mx, 0.6, mz);
  mergePartsByMaterial(mg);
  sceneForestGroup.add(mg);
  registerFlip(mg, mx, mz, true, 2);
}

// ---- SIMPLE SEEDED 3D TREES (no pop-up folding — always fully assembled) ----
// One trunk, a few branches, one coherent canopy made of 2-3 jittered felt
// masses. Seeded by position so each A/B pair shares its silhouette, and
// four canopy styles (round / tall / umbrella / pine) + bare winter variants
// mean no two neighbourhoods grow the same tree.
const treeTrunkMat = new THREE.MeshPhysicalMaterial({
  map: feltBrownMaps.map, normalMap: feltBrownMaps.normalMap, roughnessMap: feltBrownMaps.roughnessMap,
  roughness: 1, sheen: 0.6, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xc9a06a)
});
const treeDeadMat = new THREE.MeshStandardMaterial({ color: 0x33262e, roughness: 1 });
const treeCanopyMats = [0xffffff, 0xdcebBE, 0xcfe0b2].map((tint) => new THREE.MeshPhysicalMaterial({
  ...feltLeafMaps, color: tint, roughness: 1,
  sheen: 0.9, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xbfe3a0)
}));
const treePineMats = [0x4a6b3a, 0x3d5c30, 0x557542].map((c) => new THREE.MeshPhysicalMaterial({
  ...feltLeafMaps, color: c, roughness: 1,
  sheen: 0.7, sheenRoughness: 0.65, sheenColor: new THREE.Color(0x9fc48a)
}));
function treeSeedFor(x, z) {
  return ((Math.round((x + 90) * 13) * 73856093) ^ (Math.round((z + 90) * 7) * 19349663)) >>> 0;
}
function limbBetween(g, from, to, r0, r1, mat) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 6), mat);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  g.add(m);
  return m;
}
function makeSimpleTree(parent, x, z, opts = {}) {
  const s = opts.s || 1;
  const isForest = !!opts.isForest;
  const seed = opts.seed !== undefined ? opts.seed : treeSeedFor(x, z);
  const rng = rngFor(seed);
  const styleIdx = opts.style !== undefined ? opts.style : (seed % 4);
  const g = new THREE.Group();
  g.position.set(x, 0.6, z);
  const trunkMat = isForest ? treeDeadMat : treeTrunkMat;
  const trunkH = (3.4 + rng() * 0.9) * s;
  // Tapered trunk in two seated segments with a gentle lean
  const leanX = (rng() - 0.5) * 0.5 * s, leanZ = (rng() - 0.5) * 0.5 * s;
  const mid = new THREE.Vector3(leanX * 0.4, trunkH * 0.52, leanZ * 0.4);
  const top = new THREE.Vector3(leanX, trunkH, leanZ);
  limbBetween(g, new THREE.Vector3(0, -0.15, 0), mid, 0.42 * s, 0.3 * s, trunkMat);
  limbBetween(g, mid, top, 0.3 * s, 0.19 * s, trunkMat);
  // Root flare where the trunk meets the ground
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * s, 0.68 * s, 0.7 * s, 7), trunkMat);
  flare.position.y = 0.3 * s;
  flare.castShadow = true;
  g.add(flare);

  const branchCount = isForest ? 4 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 2);
  for (let i = 0; i < branchCount; i++) {
    const a = (i / branchCount) * Math.PI * 2 + rng() * 1.2;
    const startY = trunkH * (0.55 + rng() * 0.4);
    const from = new THREE.Vector3(leanX * (startY / trunkH), startY, leanZ * (startY / trunkH));
    const len = (1.3 + rng() * 1.1) * s * (isForest ? 1.25 : 1);
    const to = new THREE.Vector3(
      from.x + Math.cos(a) * len * 0.75,
      from.y + len * (0.55 + rng() * 0.4),
      from.z + Math.sin(a) * len * 0.75);
    limbBetween(g, from, to, 0.15 * s, 0.06 * s, trunkMat);
    if (isForest) {
      // bare winter twigs: two smaller limbs off each branch tip (varied)
      for (const ta of [0.7, -0.85]) {
        const t2 = new THREE.Vector3(
          to.x + Math.cos(a + ta) * len * 0.42,
          to.y + len * 0.38,
          to.z + Math.sin(a + ta) * len * 0.42);
        limbBetween(g, to, t2, 0.05 * s, 0.018 * s, trunkMat);
      }
    }
  }

  if (!isForest) {
    const canopyMat = treeCanopyMats[seed % treeCanopyMats.length];
    const blob = (cx, cy, cz, r, sy) => {
      const m = new THREE.Mesh(jitterGeometry(new THREE.IcosahedronGeometry(r, 2), 0.22), canopyMat);
      m.position.set(cx, cy, cz);
      m.scale.set(1, sy, 1);
      m.rotation.y = rng() * 3;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    if (styleIdx === 0) {          // round: three clustered masses
      blob(top.x, top.y + 1.35 * s, top.z, 1.75 * s, 0.82);
      blob(top.x - 1.3 * s, top.y + 0.75 * s, top.z + 0.3 * s, 1.25 * s, 0.8);
      blob(top.x + 1.25 * s, top.y + 0.85 * s, top.z - 0.25 * s, 1.3 * s, 0.82);
    } else if (styleIdx === 1) {   // tall oval
      blob(top.x, top.y + 1.5 * s, top.z, 1.5 * s, 1.35);
      blob(top.x + (rng() - 0.5), top.y + 2.6 * s, top.z, 1.0 * s, 1.1);
    } else if (styleIdx === 2) {   // umbrella: one wide flat shelf
      blob(top.x, top.y + 1.15 * s, top.z, 2.15 * s, 0.45);
      blob(top.x + 0.5 * s, top.y + 1.75 * s, top.z - 0.3 * s, 1.2 * s, 0.5);
    } else {                        // pine: three stacked felt cones
      const pineMat = treePineMats[seed % treePineMats.length];
      let py = top.y + 0.2 * s;
      for (const [pr, ph] of [[1.75, 2.0], [1.35, 1.8], [0.9, 1.6]]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(pr * s, ph * s, 8), pineMat);
        cone.position.set(top.x + (rng() - 0.5) * 0.2, py + ph * s / 2, top.z + (rng() - 0.5) * 0.2);
        cone.castShadow = true;
        g.add(cone);
        py += ph * s * 0.52;
      }
    }
  } else if (styleIdx === 3) {
    // Dead pine: sparse dark cones on the bare trunk (storm skeleton)
    const deadPineMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 1, flatShading: true });
    let py = top.y - 0.4 * s;
    for (const [pr, ph] of [[1.5, 1.9], [1.1, 1.7], [0.65, 1.5]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(pr * s, ph * s, 7), deadPineMat);
      cone.position.set(top.x, py + ph * s / 2, top.z);
      cone.castShadow = true;
      g.add(cone);
      py += ph * s * 0.55;
    }
  }

  mergePartsByMaterial(g);
  parent.add(g);
  colliders.push({ x, z, r: 1.0 * s });
  const sphere = new THREE.Sphere(new THREE.Vector3(x, 0.6 + 2.9 * s, z), 3.6 * s + 1);
  registerFlip(g, x, z, isForest, 4 * s, false, sphere);
  return g;
}

// Small tilted stone markers where signs used to pop up (symbols only)
function makeStoneMarker(parent, x, z, isForest) {
  const seed = treeSeedFor(x, z);
  const rng = rngFor(seed);
  const g = new THREE.Group();
  g.position.set(x, 0.62, z);
  g.rotation.y = rng() * Math.PI * 2;
  const mat = isForest ? partMats.stoneDark : partMats.stone;
  const hgt = 1.5 + rng() * 0.5;
  const slab = partBox(g, 1.15, hgt, 0.3, mat, 0, hgt / 2, 0, 0, 0, (rng() - 0.5) * 0.16);
  slab.castShadow = true;
  partBox(g, 1.6, 0.3, 0.8, mat, 0, 0.12, 0);
  // crayon X carved on the face (never words)
  const groove = new THREE.MeshBasicMaterial({ color: 0x2c241c });
  partBox(g, 0.55, 0.1, 0.04, groove, 0, hgt * 0.68, 0.17, 0, 0, Math.PI / 4, false);
  partBox(g, 0.55, 0.1, 0.04, groove, 0, hgt * 0.68, 0.17, 0, 0, -Math.PI / 4, false);
  mergePartsByMaterial(g);
  parent.add(g);
  colliders.push({ x, z, r: 0.8 });
  registerFlip(g, x, z, isForest, 2, false,
    new THREE.Sphere(new THREE.Vector3(x, 1.4, z), 2.2));
}

// Town trees (inner ring) — styles cycle by seed so neighbours differ
for (const [tx, tz, ts] of [[-15, 2, 1.05], [-12, 8, 0.95], [-22, 6, 1.1], [12, 6, 1.05], [18, 2, 1.15], [14, -2, 0.9], [8, 13, 1.0], [-18, -3, 0.95]]) {
  makeSimpleTree(sceneTownGroup, tx, tz, { s: ts, style: Math.abs(treeSeedFor(tx, tz)) % 4 });
}
makeStoneMarker(sceneTownGroup, 0, 8, false);
makeStoneMarker(sceneTownGroup, -6, 12, false);

// The witch's forest — dense varied dead trees crowding (never ON) the path
for (const [tx, tz, ts] of [
  [6, 10, 1.15], [-12, 8, 1.0], [-10, 14, 1.2], [12, 15, 1.05], [-15, 20, 1.25],
  [16, 22, 1.25], [-8, 24, 1.1], [10, 27, 1.2], [-17, 30, 1.15], [15, 32, 1.3],
  [-11, 36, 1.2], [13, 38, 1.05], [-19, 40, 1.2], [19, 41, 1.25], [-5, 44, 1.1],
  [-24, 26, 1.3], [24, 28, 1.3], [-28, 38, 1.35], [27, 14, 1.15],
  [-16, -12, 1.2], [16, -10, 1.15], [-11, -18, 1.1], [12, -20, 1.35],
  [-20, -24, 1.25], [21, -26, 1.2], [-8, -28, 1.05], [9, -30, 1.1],
  [-18, -34, 1.2], [18, -36, 1.3], [-7, -14, 1.05], [8, -16, 1.1]
]) {
  makeSimpleTree(sceneForestGroup, tx, tz, { s: ts, isForest: true });
}
makeStoneMarker(sceneForestGroup, 3.5, 18, true);

// Town edge pines ring the settlement on every side
for (const [tx, tz, ts] of [
  [-36, -20, 1.15], [36, -18, 1.15], [-37, 2, 1.2], [37, 4, 1.2], [-36, 24, 1.15],
  [36, 26, 1.15], [-24, -40, 1.2], [24, -40, 1.2], [-25, 42, 1.2], [25, 42, 1.2]
]) {
  makeSimpleTree(sceneTownGroup, tx, tz, { s: ts });
  makeSimpleTree(sceneForestGroup, tx, tz, { s: ts, isForest: true });
}

// Giant Real-Life Object: Black-Bottomed Spoon (towering across the huge page!)
const spoonGroup = new THREE.Group();
const metalMat = new THREE.MeshStandardMaterial({ color: 0xbac2ca, metalness: 0.75, roughness: 0.32 });
const sootMat = new THREE.MeshStandardMaterial({ color: 0x120f10, roughness: 0.95 });

const handle = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.28, 1.05), metalMat);
handle.position.set(4.5, 0.88, 0);
handle.castShadow = true;
spoonGroup.add(handle);

const bowl = new THREE.Mesh(new THREE.SphereGeometry(2.7, 28, 18, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), metalMat);
bowl.scale.set(1.25, 0.44, 0.86);
bowl.position.set(-1.9, 1.25, 0);
bowl.castShadow = true;
spoonGroup.add(bowl);

const soot = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), sootMat);
soot.rotation.x = Math.PI / 2;
soot.position.set(-1.9, 0.16, 0);
spoonGroup.add(soot);

spoonGroup.position.set(5.4, 0.55, 2.8);
spoonGroup.rotation.y = -0.35;
spoonGroup.rotation.z = 0.05;
sceneTownGroup.add(spoonGroup);
registerFlip(spoonGroup, 5.4, 2.8, false, 6);

// ---- 3D STUFFED PUPPET PRINCE — soft handmade doll built from felt parts ----
// Button eyes with thread crosses, yarn-strand hair (tubes), plush swinging
// arms/legs, felt tunic + cape, button buckle/clasp, felt crown, toy sword.
function makePrinceBlobTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const cx = cv.getContext('2d');
  const g = cx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(20,16,10,0.42)');
  g.addColorStop(0.6, 'rgba(20,16,10,0.22)');
  g.addColorStop(1, 'rgba(20,16,10,0)');
  cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

// The 2D stuffed-puppet Prince: four hand-drawn canvas angles (front / back /
// left / right) of the real kid — yarn-twist locks, red hoodie, tan backpack —
// finished with a fibre-stroke pass so the print reads as felt, not pixels.
function makePrinceAngleTexture(angle) {
  const W = 512, H = 640;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const rng = rngFor(7700 + angle.length * 131 + angle.charCodeAt(0) * 17);

  // flat faceted paper-cutout palette (the helmeted knight kid)
  const SKIN = '#f4dcba', SKIN_S = '#eec39c';
  const STEEL = '#b9c6cf', STEEL_L = '#d3dde4', STEEL_D = '#93a5b2', STEEL_XD = '#74879a';
  const BLUE = '#4b7fb8', BLUE_D = '#3d6ca3';
  const GINGER = '#cf8438', GINGER_L = '#d98e42', GINGER_D = '#a96628';
  const GOLD = '#e8b93e', GOLD_D = '#c99a2e';
  const BROWN = '#7c5636', BROWN_D = '#5d3f26', STRAP = '#dcc9a5';
  const RED_D = '#9c352a', REDF = '#c0453e';
  const INK = 'rgba(38,30,32,0.55)';

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  const ell = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
  const circ = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
  function fillS(col, outline = true, lw = 4.5) {
    ctx.fillStyle = col; ctx.fill();
    if (outline) { ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke(); }
  }
  function poly(pts, col, outline = true, lw = 4.5) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    fillS(col, outline, lw);
  }
  const facet = (pts, col) => poly(pts, col, false);
  function starPath(cx, cy, rO, rI) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 ? rI : rO;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function hexPath(cx, cy, rx, ry) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + i * Math.PI / 3;
      const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function cheekBlush(x, y, r) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(240,150,128,0.6)');
    g.addColorStop(1, 'rgba(240,150,128,0)');
    ctx.fillStyle = g;
    circ(x, y, r); ctx.fill();
  }
  function thickLine(x1, y1, x2, y2, w, col) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function leaf(x1, y1, c1x, c1y, x2, y2, c2x, c2y, col) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(c1x, c1y, x2, y2);
    ctx.quadraticCurveTo(c2x, c2y, x1, y1);
    ctx.closePath();
    fillS(col, true, 3.5);
  }

  function drawLower() {
    poly([[200, 470], [248, 470], [252, 552], [204, 552]], '#5f4a38'); // pants slips
    poly([[264, 470], [312, 470], [308, 552], [260, 552]], '#5f4a38');
    for (const bx of [200, 262]) { // armoured boots, front view
      rr(bx, 536, 50, 82, 12); fillS(STEEL);
      facet([[bx + 26, 542], [bx + 46, 542], [bx + 46, 612], [bx + 26, 612]], STEEL_D);
      ctx.fillStyle = '#4c4c52'; ctx.fillRect(bx + 2, 606, 46, 12); // sole band
      ctx.globalAlpha = 0.45; ell(bx + 25, 594, 19, 9); fillS(STEEL_L, false); ctx.globalAlpha = 1;
    }
    poly([[196, 452], [316, 452], [332, 508], [180, 508]], BLUE); // tunic skirt
    facet([[180, 508], [332, 508], [330, 494], [182, 494]], BLUE_D);
    poly([[188, 398], [324, 398], [342, 478], [170, 478]], STEEL); // tassets
    facet([[170, 478], [342, 478], [340, 462], [172, 462]], STEEL_D);
    ctx.strokeStyle = STEEL_XD; ctx.lineWidth = 4; // panel seams
    for (const lx of [222, 256, 290]) {
      ctx.beginPath(); ctx.moveTo(lx, 406); ctx.lineTo(lx + (lx - 256) * 0.18, 460); ctx.stroke();
    }
  }
  function drawTorsoPlate(back) {
    ctx.beginPath();
    ctx.moveTo(232, 240);
    ctx.quadraticCurveTo(256, 256, 280, 240);
    ctx.quadraticCurveTo(322, 248, 334, 292);
    ctx.quadraticCurveTo(342, 340, 332, 402);
    ctx.lineTo(180, 402);
    ctx.quadraticCurveTo(170, 340, 178, 292);
    ctx.quadraticCurveTo(190, 248, 232, 240);
    ctx.closePath();
    fillS(STEEL, true, 5);
    if (!back) {
      facet([[234, 264], [278, 264], [284, 396], [228, 396]], STEEL_L); // centre plate
      ctx.beginPath(); // gorget trim along the neckline
      ctx.moveTo(234, 243); ctx.quadraticCurveTo(256, 259, 278, 243);
      ctx.strokeStyle = STEEL_XD; ctx.lineWidth = 7; ctx.stroke();
    } else {
      ctx.globalAlpha = 0.3; ctx.fillStyle = STEEL_D; // side shade facets
      poly([[182, 402], [208, 402], [202, 290], [184, 302]], STEEL_D, false);
      poly([[304, 402], [330, 402], [328, 302], [310, 290]], STEEL_D, false);
      ctx.globalAlpha = 1;
      thickLine(256, 266, 256, 392, 4, STEEL_XD); // centre seam
    }
    poly([[182, 392], [330, 392], [330, 420], [182, 420]], BROWN); // belt
    if (!back) {
      rr(232, 396, 48, 26, 5); fillS('#8fa0ad'); // buckle frame
      rr(241, 401, 30, 16, 3); fillS(BROWN, false);
    } else {
      ctx.fillStyle = '#f3e5c2';
      for (const sx of [210, 233, 256, 279, 302]) { circ(sx, 406, 2.5); ctx.fill(); }
    }
    if (!back) { // golden star, two-tone paper facet
      starPath(256, 320, 40, 18); fillS(GOLD, true, 3.5);
      ctx.save(); starPath(256, 320, 40, 18); ctx.clip();
      ctx.globalAlpha = 0.4; ctx.fillStyle = GOLD_D; ctx.fillRect(256, 278, 42, 84); ctx.globalAlpha = 1;
      ctx.restore();
    }
  }
  function drawPauldrons() {
    for (const sx of [182, 330]) {
      ell(sx, 264, 46, 30); fillS(STEEL);
      ctx.save(); ell(sx, 264, 46, 30); ctx.clip();
      ctx.fillStyle = STEEL_D; ctx.fillRect(sx - 46, 282, 92, 14);
      ctx.globalAlpha = 0.7; ctx.fillStyle = STEEL_L; ctx.fillRect(sx - 46, 238, 92, 12); ctx.globalAlpha = 1;
      ctx.restore();
      ell(sx, 264, 46, 30); ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke();
    }
  }
  function drawArms() {
    poly([[172, 286], [140, 452], [176, 462], [202, 304]], BLUE); // viewer-left sleeve
    facet([[188, 300], [202, 304], [176, 462], [164, 458]], BLUE_D);
    poly([[150, 376], [182, 384], [178, 452], [144, 446]], STEEL); // steel vambrace
    thickLine(148, 392, 180, 399, 4, STEEL_XD);
    thickLine(146, 420, 178, 426, 4, STEEL_XD);
    ell(156, 470, 25, 27); fillS(BROWN); // brown glove
    circ(174, 460, 11); fillS(BROWN, false);
    poly([[340, 286], [372, 452], [336, 462], [310, 304]], BLUE); // viewer-right sleeve
    facet([[324, 300], [310, 304], [336, 462], [348, 458]], BLUE_D);
    ell(356, 470, 25, 27); fillS(SKIN); // bare hand
    circ(338, 460, 11); fillS(SKIN, false);
  }
  function drawScabbard() {
    ctx.save();
    ctx.translate(324, 402); ctx.rotate(0.30);
    poly([[-10, -2], [10, -2], [7, 108], [-7, 108]], BROWN_D); // sheath
    poly([[-7, 108], [7, 108], [0, 126]], STEEL_D);            // steel chape
    rr(-26, -8, 52, 11, 4); fillS(STEEL_D);                    // guard
    rr(-6, -32, 12, 26, 4); fillS(BROWN);                      // grip
    circ(0, -38, 9); fillS(STEEL_L);                           // pommel
    ctx.restore();
  }
  function drawShield() {
    const shieldPath = (t) => {
      const x0 = 182 + t, x1 = 330 - t, y0 = 268 + t, bot = 462 - t;
      ctx.beginPath();
      ctx.moveTo(x0 + 14, y0);
      ctx.lineTo(x1 - 14, y0);
      ctx.quadraticCurveTo(x1, y0, x1, y0 + 46);
      ctx.quadraticCurveTo(x1 - 6, 390, 256, bot);
      ctx.quadraticCurveTo(x0 + 6, 390, x0, y0 + 46);
      ctx.quadraticCurveTo(x0, y0, x0 + 14, y0);
      ctx.closePath();
    };
    shieldPath(0); fillS('#7c5230', true, 5);       // wooden rim
    shieldPath(11); fillS('#7fa3c8', false);        // blue face
    ctx.save(); shieldPath(11); ctx.clip();
    ctx.globalAlpha = 0.18; ctx.fillStyle = '#ffffff'; ctx.fillRect(190, 268, 60, 200); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#5f7fa3'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(256, 282); ctx.lineTo(256, 430); ctx.stroke();
    ctx.restore();
    circ(256, 338, 17); fillS(STEEL_L);             // boss
    circ(256, 338, 8); fillS(STEEL, false);
    ctx.fillStyle = '#5d3f26';                      // rim rivets
    for (const [rx, ry] of [[206, 292], [256, 284], [306, 292], [312, 352], [200, 352], [292, 420], [220, 420]]) { circ(rx, ry, 4.5); ctx.fill(); }
  }
  function drawHelmet(rimDip) {
    leaf(250, 66, 216, 26, 206, 4, 236, 30, GOLD);   // yellow plume (behind)
    leaf(264, 62, 268, 14, 294, 2, 284, 44, REDF);   // red plume (front)
    const dome = () => {
      ctx.beginPath();
      ctx.moveTo(140, 170);
      ctx.quadraticCurveTo(148, 58, 256, 42);
      ctx.quadraticCurveTo(364, 58, 372, 170);
      ctx.quadraticCurveTo(256, 170 + rimDip, 140, 170);
      ctx.closePath();
    };
    dome(); fillS(STEEL, true, 5);
    ctx.save(); dome(); ctx.clip();
    ctx.globalAlpha = 0.85; ctx.fillStyle = STEEL_L; // centre plate
    ctx.beginPath();
    ctx.moveTo(222, 46); ctx.quadraticCurveTo(214, 120, 220, 172);
    ctx.lineTo(292, 172); ctx.quadraticCurveTo(298, 120, 290, 46);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.3; ctx.fillStyle = STEEL_D;  // side facets
    ctx.fillRect(140, 40, 74, 140); ctx.fillRect(298, 40, 74, 140);
    ctx.globalAlpha = 1; ctx.restore();
    dome(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); // crisp outline
    ctx.beginPath(); // rim band
    ctx.moveTo(144, 168); ctx.quadraticCurveTo(256, 168 + rimDip, 368, 168);
    ctx.strokeStyle = STEEL_XD; ctx.lineWidth = 11; ctx.stroke();
    ctx.fillStyle = STEEL_D; // rim rivets
    for (const rx of [176, 216, 256, 296, 336]) { circ(rx, 166 + rimDip * (1 - Math.abs(rx - 256) / 116), 4); ctx.fill(); }
    circ(256, 46, 8); fillS(STEEL_XD); // top button under the plume
    poly([[136, 158], [168, 166], [162, 232], [132, 224]], STEEL_D); // cheek guards
    poly([[376, 158], [344, 166], [350, 232], [380, 224]], STEEL_D);
  }
  function sideTufts() {
    poly([[148, 156], [176, 164], [158, 214]], GINGER);
    poly([[182, 166], [202, 176], [186, 220]], GINGER_L);
    poly([[364, 156], [336, 164], [354, 214]], GINGER);
    poly([[330, 166], [310, 176], [326, 220]], GINGER_L);
  }
  function drawEars() {
    for (const sx of [142, 370]) {
      circ(sx, 190, 27); fillS(SKIN);
      ctx.strokeStyle = 'rgba(180,110,70,0.5)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(sx, 190, 15, 0.6, 5.2); ctx.stroke();
    }
  }

  if (angle === 'front' || angle === 'back') {
    const back = angle === 'back';
    drawLower();
    rr(240, 220, 32, 40, 9); fillS(SKIN_S, false); // neck
    drawTorsoPlate(back);
    if (back) {
      drawShield();
      ell(256, 262, 58, 27); fillS(RED_D); // hood lump over the shield top
    }
    drawPauldrons();
    if (back) poly([[332, 448], [354, 448], [350, 514], [330, 514]], BROWN_D); // scabbard tip at the hip
    else drawScabbard();
    drawArms();
    drawEars();
    ell(256, 172, 114, 106); fillS(SKIN, true, 5); // head
    if (back) {
      poly([[216, 176], [296, 176], [290, 254], [222, 254]], GINGER_D); // nape hair under the rim
      poly([[228, 252], [248, 252], [238, 274]], GINGER);
      poly([[264, 252], [284, 252], [276, 274]], GINGER);
    } else {
      cheekBlush(188, 240, 26); cheekBlush(324, 240, 26);
      for (const sx of [212, 300]) { // hexagonal bead eyes
        hexPath(sx, 214, 15, 21); fillS('#1c1618', false);
        circ(sx + 5, 205, 3.2); ctx.fillStyle = 'rgba(255,250,240,0.85)'; ctx.fill();
      }
      poly([[196, 184], [220, 178], [222, 188], [198, 194]], GINGER_D); // brows
      poly([[292, 178], [316, 184], [314, 194], [290, 188]], GINGER_D);
      poly([[248, 234], [264, 234], [256, 250]], '#e89a7e'); // tiny triangle nose
      facet([[256, 234], [264, 234], [256, 250]], '#d98a68');
      ctx.strokeStyle = '#8a4a3a'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; // smile
      ctx.beginPath(); ctx.arc(256, 254, 12, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    }
    drawHelmet(back ? 8 : 16);
    if (back) {
      sideTufts();
    } else {
      // ginger fringe spikes poking out under the front rim
      [[196, 168, 190], [226, 164, 186], [256, 162, 192], [286, 164, 186], [316, 168, 190]].forEach(([cx, by, tipY], i) => {
        poly([[cx - 13, by], [cx + 13, by], [cx + (i % 2 ? -6 : 6), tipY]], i % 2 ? GINGER_L : GINGER);
      });
      sideTufts();
    }
  } else {
    // ---- side profile (drawn facing right; 'left' is mirrored) ----
    if (angle === 'left') { ctx.translate(W, 0); ctx.scale(-1, 1); }
    poly([[238, 300], [216, 440], [248, 448], [264, 312]], BLUE_D); // far arm
    circ(232, 456, 20); fillS('#e8c39c', false);
    poly([[236, 456], [280, 456], [274, 540], [240, 540]], '#6b543f'); // back leg
    poly([[286, 456], [328, 456], [330, 540], [292, 540]], '#5f4a38'); // front leg
    poly([[296, 466], [314, 466], [318, 532], [300, 532]], BROWN_D);   // scabbard tip
    for (const [bx, toe] of [[232, 300], [282, 352]]) { // boots in profile, toes right
      ctx.beginPath();
      ctx.moveTo(bx, 532);
      ctx.lineTo(bx + 42, 532);
      ctx.lineTo(bx + 50, 578);
      ctx.quadraticCurveTo(toe, 598, toe - 4, 610);
      ctx.lineTo(bx + 2, 612);
      ctx.lineTo(bx - 2, 566);
      ctx.closePath();
      fillS(STEEL);
      facet([[bx + 22, 536], [bx + 40, 536], [bx + 48, 578], [bx + 24, 578]], STEEL_D);
      ctx.fillStyle = '#4c4c52'; ctx.fillRect(bx - 1, 604, toe - bx - 2, 9);
    }
    poly([[234, 452], [324, 452], [332, 504], [228, 504]], BLUE); // tunic wedge
    poly([[228, 398], [322, 398], [334, 474], [222, 474]], STEEL); // tassets wedge
    facet([[222, 474], [334, 474], [332, 460], [224, 460]], STEEL_D);
    poly([[196, 268], [208, 268], [204, 446], [192, 438]], BROWN_D);        // shield rim edge
    poly([[206, 274], [230, 274], [226, 450], [202, 442]], '#7fa3c8');      // shield face sliver
    rr(250, 220, 34, 48, 9); fillS(SKIN_S, false); // neck
    ctx.beginPath(); // torso profile
    ctx.moveTo(252, 258);
    ctx.quadraticCurveTo(312, 266, 328, 330);
    ctx.quadraticCurveTo(336, 372, 330, 404);
    ctx.lineTo(230, 404);
    ctx.quadraticCurveTo(214, 340, 224, 292);
    ctx.quadraticCurveTo(232, 264, 252, 258);
    ctx.closePath();
    fillS(STEEL, true, 5);
    facet([[252, 262], [312, 272], [326, 340], [300, 398], [258, 398], [246, 330]], STEEL_L); // chest plate facet
    poly([[228, 392], [330, 392], [330, 420], [228, 420]], BROWN); // belt
    rr(310, 396, 20, 22, 3); fillS(STEEL_D, false); // buckle at the front
    poly([[326, 296], [344, 318], [326, 338]], GOLD); // star sliver at the chest edge
    ell(226, 266, 38, 28); fillS(RED_D); // hood lump
    ell(270, 268, 42, 28); fillS(STEEL); // pauldron cap
    ctx.save(); ell(270, 268, 42, 28); ctx.clip();
    ctx.fillStyle = STEEL_D; ctx.fillRect(228, 282, 84, 12); ctx.restore();
    ell(270, 268, 42, 28); ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.stroke();
    thickLine(262, 272, 318, 352, 24, STRAP); // shoulder strap across the chest
    rr(306, 338, 20, 26, 4); fillS('#8a6f4d', false); // strap buckle
    poly([[264, 296], [290, 290], [308, 432], [282, 450], [256, 442]], BLUE); // near sleeve
    poly([[272, 378], [304, 384], [300, 448], [268, 442]], STEEL); // vambrace
    thickLine(274, 396, 302, 401, 4, STEEL_XD);
    thickLine(272, 420, 300, 424, 4, STEEL_XD);
    ell(290, 462, 23, 25); fillS(BROWN); // brown glove (near hand)
    circ(308, 452, 10); fillS(BROWN, false);
    ell(256, 170, 102, 108); fillS(SKIN, true, 5); // head profile
    circ(262, 202, 25); fillS(SKIN); // ear
    ctx.strokeStyle = 'rgba(180,110,70,0.5)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(262, 202, 14, 0.6, 5.2); ctx.stroke();
    ctx.beginPath(); // ginger hair mass (back + top), inner hairline sweeps down
    ctx.moveTo(350, 142);
    ctx.quadraticCurveTo(322, 58, 254, 46);
    ctx.quadraticCurveTo(168, 52, 154, 160);
    ctx.quadraticCurveTo(150, 240, 176, 298);
    ctx.quadraticCurveTo(214, 236, 258, 186);
    ctx.quadraticCurveTo(306, 150, 350, 142);
    ctx.closePath();
    fillS(GINGER_D, true, 4.5);
    hexPath(316, 206, 13, 19); fillS('#1c1618', false); // eye
    circ(320, 198, 3); ctx.fillStyle = 'rgba(255,250,240,0.85)'; ctx.fill();
    poly([[298, 180], [326, 174], [328, 184], [300, 190]], GINGER_D); // brow
    poly([[330, 224], [358, 240], [322, 254]], SKIN); // nose wedge at the profile edge
    cheekBlush(300, 236, 24);
    ctx.strokeStyle = '#8a4a3a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(334, 254, 9, Math.PI * 0.15, Math.PI * 0.8); ctx.stroke();
    leaf(254, 58, 212, 24, 182, 8, 216, 40, GOLD);   // plume sweeping back
    leaf(268, 54, 262, 12, 284, 2, 284, 42, REDF);   // red plume, front leaf
    ctx.beginPath(); // helmet dome in profile
    ctx.moveTo(350, 144);
    ctx.quadraticCurveTo(322, 56, 256, 42);
    ctx.quadraticCurveTo(176, 50, 160, 158);
    ctx.quadraticCurveTo(256, 172, 350, 144);
    ctx.closePath();
    fillS(STEEL, true, 5);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(350, 144);
    ctx.quadraticCurveTo(322, 56, 256, 42);
    ctx.quadraticCurveTo(176, 50, 160, 158);
    ctx.quadraticCurveTo(256, 172, 350, 144);
    ctx.closePath(); ctx.clip();
    ctx.globalAlpha = 0.85; ctx.fillStyle = STEEL_L; ctx.fillRect(228, 40, 56, 140);
    ctx.globalAlpha = 0.3; ctx.fillStyle = STEEL_D;
    ctx.fillRect(150, 40, 62, 140); ctx.fillRect(300, 40, 56, 140);
    ctx.globalAlpha = 1; ctx.restore();
    ctx.beginPath();
    ctx.moveTo(350, 144);
    ctx.quadraticCurveTo(322, 56, 256, 42);
    ctx.quadraticCurveTo(176, 50, 160, 158);
    ctx.quadraticCurveTo(256, 172, 350, 144);
    ctx.closePath(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); // rim band
    ctx.moveTo(348, 146); ctx.quadraticCurveTo(256, 170, 164, 158);
    ctx.strokeStyle = STEEL_XD; ctx.lineWidth = 11; ctx.stroke();
    ctx.fillStyle = STEEL_D;
    for (const [rx, ry] of [[202, 158], [242, 162], [282, 160], [320, 152]]) { circ(rx, ry, 4); ctx.fill(); }
    poly([[302, 140], [332, 148], [328, 234], [298, 228]], STEEL_D); // cheek guard
    poly([[318, 142], [342, 150], [332, 192]], GINGER); // fringe spikes under the front rim
    poly([[340, 150], [360, 160], [348, 196]], GINGER_L);
    poly([[236, 150], [256, 158], [244, 206]], GINGER); // lock before the ear
    poly([[176, 190], [196, 200], [186, 248]], GINGER_D); // nape strands
    poly([[196, 214], [214, 224], [204, 264]], GINGER);
    if (angle === 'left') ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // paper grain: faint fibre strokes kept inside the silhouette
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 700; i++) {
    const x = rng() * W, y = rng() * H;
    const a = rng() * Math.PI * 2, len = 4 + rng() * 11;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,246,230,0.05)' : 'rgba(40,26,16,0.05)';
    ctx.lineWidth = 1 + rng() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex2 = new THREE.CanvasTexture(cv);
  tex2.colorSpace = THREE.SRGBColorSpace;
  tex2.anisotropy = 4;
  return tex2;
}

function buildPrinceSprite() {
  const group = new THREE.Group();
  const tex = {
    front: makePrinceAngleTexture('front'),
    back: makePrinceAngleTexture('back'),
    right: makePrinceAngleTexture('right'),
    left: makePrinceAngleTexture('left')
  };
  const mat = new THREE.MeshLambertMaterial({
    map: tex.front, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide
  });
  // cylindrical billboard: the paper puppet always faces the camera;
  // the drawn angle swaps as the Prince turns relative to the view
  const billboard = new THREE.Group();
  group.add(billboard);
  const pivot = new THREE.Group();
  billboard.add(pivot);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.94), mat);
  plane.position.y = 1.47;
  pivot.add(plane);
  // soft felt contact shadow on the ground (sprite casts no shadow-map shadow)
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshBasicMaterial({ map: makePrinceBlobTexture(), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  blob.renderOrder = 1;
  group.add(blob);
  return { group, billboard, pivot, mat, tex, angle: 'front' };
}

const princeRig = buildPrinceSprite();
const prince = princeRig.group;
prince.position.set(4.2, 0.62, 12); // on the winding path, foreground of the opening shot
p1.add(prince);

let princeFacing = 0; // radians (0 = +Z toward default camera)

// (Chapter I is one continuous spread: town north, witch's forest south — no page swaps)

// ---- The White Stone (Milk Tooth) — resting at the witch's house in the forest ----
const whiteStone = new THREE.Mesh(
  new THREE.DodecahedronGeometry(1.45, 1),
  new THREE.MeshStandardMaterial({
    color: 0xfaf4e8,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.5,
    roughness: 0.35
  })
);
whiteStone.scale.set(0.9, 1.2, 0.75);
whiteStone.position.set(-1.6, 2.4, 34.5); // on the forest trail, just before the witch's fence gap
whiteStone.castShadow = true;
sceneForestGroup.add(whiteStone); // the stone exists only in the masked forest scene
registerFlip(whiteStone, -1.6, 34.5, true, 3);

// ---- THE TRAIL (same winding path in both scenes: sunny dirt / midnight packed snow) ----
function trailX(z) { return Math.sin(z * 0.13) * 4.2; }
{
  const trailGeo = new THREE.CircleGeometry(1, 18);
  const trailTownMat = new THREE.MeshStandardMaterial({ map: makeDirtTexture('#c9ae82', '#a98a62'), bumpMap: makeDirtTexture('#808080', '#5a5a5a'), bumpScale: 0.3, roughness: 1.0, alphaMap: trailFeatherTex, transparent: true, depthWrite: false });
  const trailSnowTex = makeSnowGroundTexture();
  const trailForestMat = new THREE.MeshStandardMaterial({ map: trailSnowTex, bumpMap: trailSnowTex, bumpScale: 0.25, color: 0xdcebf8, roughness: 1.0, alphaMap: trailFeatherTex, transparent: true, depthWrite: false });
  for (let z = -46; z <= 46; z += 1.8) {
    for (const [tmat, parent] of [[trailTownMat, sceneTownGroup], [trailForestMat, sceneForestGroup]]) {
      const seg = new THREE.Mesh(trailGeo, tmat);
      seg.rotation.x = -Math.PI / 2;
      seg.renderOrder = 3;
      seg.rotation.z = -Math.atan2(trailX(z + 1) - trailX(z - 1), 2);
      seg.scale.set(2.5, 3.6, 1);
      seg.position.set(trailX(z), 0.655, z);
      seg.receiveShadow = true;
      parent.add(seg);
      registerFlip(seg, trailX(z), z, parent === sceneForestGroup, 3.5);
    }
  }
  // Snow drifts banked across the page — Scene B only (midnight storm buries everything)
  const driftGeo = new THREE.SphereGeometry(1, 10, 7);
  const driftMat = new THREE.MeshStandardMaterial({ color: 0xe9eef6, roughness: 1.0 });
  for (let i = 0; i < 46; i++) {
    let dx = (Math.random() - 0.5) * 122;
    const dz = (Math.random() - 0.5) * 92;
    if (Math.abs(dx - trailX(dz)) < 5) dx += (dx > trailX(dz) ? 7 : -7);
    const drift = new THREE.Mesh(driftGeo, driftMat);
    drift.scale.set(2 + Math.random() * 4.5, 0.35 + Math.random() * 0.55, 1.5 + Math.random() * 2.6);
    drift.position.set(dx, 0.58, dz);
    drift.receiveShadow = true;
    sceneForestGroup.add(drift);
    registerFlip(drift, dx, dz, true, 5.5);
  }
}

// ---- THE NPC — hooded figure waiting at the FAR END of the map (zero words) ----
// She stands beyond the Bell Tower at the north edge, lantern lit in the storm.
// Walk to her and the masked forest scene takes over behind your camera.
function makeNpcTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 384;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 384);
  ctx.lineJoin = 'round';
  // Long dark cloak (paper cutout with cream edge)
  ctx.fillStyle = '#2c2438';
  ctx.strokeStyle = '#f6eedc';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(128, 84);
  ctx.quadraticCurveTo(84, 96, 78, 190);
  ctx.quadraticCurveTo(72, 290, 66, 352);
  ctx.quadraticCurveTo(128, 372, 190, 352);
  ctx.quadraticCurveTo(184, 290, 178, 190);
  ctx.quadraticCurveTo(172, 96, 128, 84);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // Hood
  ctx.fillStyle = '#3a3049';
  ctx.beginPath();
  ctx.arc(128, 92, 52, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(170, 150, 150, 158);
  ctx.quadraticCurveTo(128, 138, 106, 158);
  ctx.quadraticCurveTo(86, 150, 92, 92);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // Shadowed pale face, eyes downcast (she never looks at you)
  ctx.fillStyle = '#e8d9c4';
  ctx.beginPath();
  ctx.ellipse(128, 112, 30, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241e26';
  ctx.beginPath(); ctx.ellipse(116, 112, 4.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(140, 112, 4.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#241e26';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(118, 136); ctx.quadraticCurveTo(128, 140, 138, 136); ctx.stroke();
  // Mustard scarf tails whipped by the storm wind
  ctx.strokeStyle = '#d9a84e';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(112, 162); ctx.quadraticCurveTo(84, 200, 52, 214); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(144, 162); ctx.quadraticCurveTo(170, 196, 202, 204); ctx.stroke();
  // Arm raised holding the lantern toward the traveller
  ctx.strokeStyle = '#2c2438';
  ctx.lineWidth = 17;
  ctx.beginPath(); ctx.moveTo(168, 210); ctx.quadraticCurveTo(202, 196, 216, 178); ctx.stroke();
  // Lantern (warm amber, the only warm light at the world's edge)
  const lg = ctx.createRadialGradient(222, 158, 2, 222, 158, 34);
  lg.addColorStop(0, 'rgba(255, 214, 130, 0.95)');
  lg.addColorStop(1, 'rgba(255, 170, 70, 0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(222, 158, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb85c';
  ctx.strokeStyle = '#241c1a';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(210, 142, 24, 32, 5); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(216, 142); ctx.quadraticCurveTo(222, 128, 228, 142); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const npcGroup = new THREE.Group();
const npcSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeNpcTexture(), transparent: true, alphaTest: 0.08 }));
npcSprite.scale.set(3.4, 5.1, 1);
npcSprite.position.y = 2.55;
npcGroup.add(npcSprite);
// Lantern light + trampled snow ring at her feet
const npcLight = new THREE.PointLight(0xffb85c, 7, 22, 1.7);
npcLight.position.set(1.9, 2.1, 0.4);
npcGroup.add(npcLight);
const npcRing = new THREE.Mesh(
  new THREE.RingGeometry(1.7, 2.15, 28),
  new THREE.MeshBasicMaterial({ color: 0xffcf8a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
);
npcRing.rotation.x = -Math.PI / 2;
npcRing.position.y = 0.09;
npcGroup.add(npcRing);
npcGroup.position.set(0, 0.6, -43); // far north edge, beyond the Bell Tower
p1.add(npcGroup);

// ---- THE STORM — driving snow that follows the Prince everywhere ----
const count = 900;
const posArr = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  posArr[i * 3] = (Math.random() - 0.5) * 52;
  posArr[i * 3 + 1] = Math.random() * 17;
  posArr[i * 3 + 2] = (Math.random() - 0.5) * 52;
}
const ashGeo = new THREE.BufferGeometry();
ashGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
// Soft round sprite so flakes/petals aren't squares
function makeSoftCircleTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const ashMat = new THREE.PointsMaterial({
  color: 0xf6f9ff, size: 0.24, transparent: true, opacity: 1.0,
  map: makeSoftCircleTexture(), alphaTest: 0.01, depthWrite: false
});
const ashPoints = new THREE.Points(ashGeo, ashMat);
ashPoints.frustumCulled = false;
scene.add(ashPoints);

// Sunny-town petals — gentle pink drift, the DAY counterpart of the snow.
// The snow belongs to the transition rule: it only exists in Scene B, so
// its opacity is driven by atmosphereMix (0 before the trigger, growing
// only as pieces actually flip). Petals fade out as midnight takes over.
const petalCount = 240;
const petalPos = new Float32Array(petalCount * 3);
for (let i = 0; i < petalCount; i++) {
  petalPos[i * 3] = (Math.random() - 0.5) * 52;
  petalPos[i * 3 + 1] = Math.random() * 13;
  petalPos[i * 3 + 2] = (Math.random() - 0.5) * 52;
}
const petalGeo = new THREE.BufferGeometry();
petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
const petalMat = new THREE.PointsMaterial({
  color: 0xffc4d8, size: 0.2, transparent: true, opacity: 0.5,
  map: makeSoftCircleTexture(), alphaTest: 0.01, depthWrite: false
});
const petalPoints = new THREE.Points(petalGeo, petalMat);
petalPoints.frustumCulled = false;
scene.add(petalPoints);

// ---- World State Engine (sky/lighting always match the zone you stand in) ----
let currentState = cloneState(ZONE_STATES.town[0]);
let targetState = cloneState(ZONE_STATES.town[0]);

function applyWorldState(s) {
  scene.background.copy(s.bg);
  scene.fog.color.copy(s.fog);
  scene.fog.density = s.fogDensity * (1 + gust * 1.6); // whiteout gust masks the swap
  hemi.color.copy(s.hemiSky);
  hemi.groundColor.copy(s.hemiGround);
  hemi.intensity = s.hemiIntensity;
  moon.color.copy(s.moonColor);
  moon.intensity = s.moonIntensity;
  bounce.color.copy(s.hemiSky);
  bounce.intensity = s.hemiIntensity * 0.30; // sky bounce lifts shadow sides (fake GI)
  scene.environmentIntensity = Math.max(0.05, s.hemiIntensity * 0.5 - atmosphereMix * 0.18);
  skyDome.material.color.copy(s.skyTint);
  ashMat.color.copy(s.particleColor);
  // SNOW IS PART OF THE TRANSITION RULE: zero before the trigger, it only
  // materializes as the world flips behind the camera (atmosphereMix).
  ashMat.opacity = Math.min(1, s.particleOpacity * atmosphereMix + gust * 0.35 * atmosphereMix);
  petalMat.opacity = (1 - atmosphereMix) * 0.5;
  ashMat.size = 0.2 + gust * 0.14;
  renderer.toneMappingExposure = s.exposure;
  for (const h of hangingItems) {
    h.obj.material.opacity = h.isSun ? s.sunOpacity : s.starOpacity;
  }
}

// THE MASK — delegated to the reusable transition controller (src/transition.js).
// Interacting with the NPC arms it; from then on each object flips whole the
// moment its bounding sphere leaves the camera frustum (zero pixels rendered).
function triggerSceneSwap() {
  if (swapTriggered || activeScene !== 'town') return;
  swapTriggered = true;
  activeScene = 'forest';
  gust = 1; // storm gust announcing the change
  showSymbol('flame', 2800);
  sceneTransition.trigger(); // unmasks Scene B pieces as they flip behind the camera
  // She was holding the mask. The gust takes her; the lantern dies with her.
  npcGroup.visible = false;
}

function updateFlipRegistry() {
  atmosphereMix = sceneTransition.update(camera, renderer, scene); // pixel-tracked flips + turn progress
}

const _forestColors = {};
for (const k of COLOR_KEYS) _forestColors[k] = new THREE.Color(ZONE_STATES.forest[0][k]);

function updateZoneFlipping() {
  // Atmosphere blends sunny -> midnight by how much of the world has flipped.
  // Before the interaction: pure Scene A. After: dusk deepening as pieces flip.
  if (!started) return;
  const a = ZONE_STATES.town[0], b = ZONE_STATES.forest[0];
  const t = cloneState(a);
  const p = atmosphereMix;
  if (p > 0) {
    for (const k of COLOR_KEYS) t[k].lerp(_forestColors[k], p);
    for (const k of NUM_KEYS) t[k] += (b[k] - t[k]) * p;
  }
  targetState = t;
}

// ---- State & Controls ----
const started = true; // demo: the world is playable from load (no cover/Open)
const keys = {};

window.addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// Orbit camera drag + zoom
let dragging = false;
let lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
});
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  camYaw -= dx * 0.006;
  camPitch = Math.max(0.18, Math.min(1.25, camPitch + dy * 0.005));
  updateCamera();
});
renderer.domElement.addEventListener('wheel', (e) => {
  camDist = Math.max(10, Math.min(44, camDist + e.deltaY * 0.02));
  updateCamera();
}, { passive: true });

// Touching the White Stone shows the tooth symbol (Chapter I — no ending yet)
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let stoneShown = false;
renderer.domElement.addEventListener('click', (e) => {
  if (!started) return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  // Clicking the NPC also interacts (she is usually met on foot)
  if (activeScene === 'town' && npcGroup.visible && raycaster.intersectObject(npcSprite).length > 0) {
    triggerSceneSwap();
    return;
  }
  if (whiteStone.userData.flipItem && whiteStone.userData.flipItem.flipped && raycaster.intersectObject(whiteStone).length > 0 && !stoneShown) {
    stoneShown = true;
    showSymbol('tooth', 3000);
    setTimeout(() => { stoneShown = false; }, 3500);
  }
});

// ---- 3D Deep Snow Footprints (with Normal/Bump Depth Map + Raised Snow Rim!) ----
const footprints = [];
const footGeo = new THREE.PlaneGeometry(1.15, 1.6);

function makeFootprintMaps() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 96;
  const ctx = c.getContext('2d');
  // Outer raised snow rim (bright highlight)
  ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
  ctx.beginPath();
  ctx.ellipse(32, 34, 23, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(32, 72, 18, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  // Deep pressed-in inner hole shadow
  const g1 = ctx.createRadialGradient(32, 32, 4, 32, 34, 20);
  g1.addColorStop(0, 'rgba(30, 26, 36, 0.82)');
  g1.addColorStop(1, 'rgba(65, 58, 72, 0.25)');
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.ellipse(32, 34, 17, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(32, 72, 13, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  // Normal/bump depth map for 3D hole illusion under candlelight
  const bc = document.createElement('canvas');
  bc.width = 64; bc.height = 96;
  const bctx = bc.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 64, 96);
  bctx.fillStyle = '#e0e0e0';
  bctx.beginPath();
  bctx.ellipse(32, 34, 23, 27, 0, 0, Math.PI * 2);
  bctx.fill();
  bctx.fillStyle = '#181818';
  bctx.beginPath();
  bctx.ellipse(32, 34, 16, 20, 0, 0, Math.PI * 2);
  bctx.fill();
  bctx.beginPath();
  bctx.ellipse(32, 72, 12, 11, 0, 0, Math.PI * 2);
  bctx.fill();
  const bumpMap = new THREE.CanvasTexture(bc);

  return { colorMap, bumpMap };
}

const footMaps = makeFootprintMaps();

let lastFootX = -999, lastFootZ = -999, footSide = 1;
function dropFootprint(x, z, yaw) {
  const mat = new THREE.MeshStandardMaterial({
    map: footMaps.colorMap,
    bumpMap: footMaps.bumpMap,
    bumpScale: 0.45,
    roughness: 0.9,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  });
  const m = new THREE.Mesh(footGeo, mat);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -yaw;
  // Offset left/right slightly for alternating boot steps
  const ox = Math.cos(yaw) * 0.48 * footSide;
  const oz = -Math.sin(yaw) * 0.48 * footSide;
  footSide *= -1;
  m.position.set(x + ox, 0.67, z + oz); // above both zone ground planes
  p1.add(m);
  if (sceneTransition) sceneTransition.invalidateCache(); // new object for the pixel pass
  footprints.push({ mesh: m, mat, life: 1.0 });
  if (footprints.length > 90) {
    const old = footprints.shift();
    p1.remove(old.mesh);
    old.mat.dispose();
  }
}

// ---- Town Square Centerpiece: stone-course well with crank, rope & bucket ----
const wellGroup = new THREE.Group();
{
  // Stone ring: open cylinder wall (stone texture), dark inner shaft,
  // water deep inside, and a rim of seated cap stones
  const ringMat = partMats.stone;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 2.12, 1.55, 14, 1, true), ringMat);
  ring.position.y = 0.78;
  ring.castShadow = true; ring.receiveShadow = true;
  wellGroup.add(ring);
  const inner = new THREE.Mesh(
    new THREE.CylinderGeometry(1.78, 1.78, 1.6, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x11141d, roughness: 1, side: THREE.BackSide }));
  inner.position.y = 0.8;
  wellGroup.add(inner);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.76, 18),
    new THREE.MeshStandardMaterial({ color: 0x22344e, roughness: 0.45 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.5;
  wellGroup.add(water);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.14, 6, 20), partMats.stoneDark);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.55;
  wellGroup.add(rim);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.16;
    const cap = partBox(wellGroup, 1.22, 0.2, 0.72, i % 2 ? partMats.stone : partMats.stoneDark,
      Math.cos(a) * 2.02, 1.68, Math.sin(a) * 2.02, 0, -a + Math.PI / 2, (Math.random() - 0.5) * 0.04);
    cap.castShadow = true;
  }
  // Foot stones + posts that run ground -> roof ridge (they carry the roof)
  for (const px of [-2.05, 2.05]) {
    partBox(wellGroup, 0.7, 0.4, 0.7, partMats.stoneDark, px, 0.2, 0);
    partBox(wellGroup, 0.34, 4.35, 0.34, partMats.darkWood, px, 2.17, 0);
    // outward foot brace from post base to the ground
    partBox(wellGroup, 1.5, 0.2, 0.2, partMats.darkWood, px + Math.sign(px) * 0.55, 0.55, 0, 0, 0, Math.sign(px) * 0.75);
  }
  // Axle across the posts with rope wraps + crank arm/handle outside +X post
  partCyl(wellGroup, 0.15, 0.15, 4.8, partMats.midWood, 0, 3.1, 0, 0, 0, Math.PI / 2, 10);
  for (const wx of [0.08, 0.22, 0.36]) {
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 6, 14), partMats.darkWood);
    wrap.rotation.y = Math.PI / 2;
    wrap.position.set(wx, 3.1, 0);
    wellGroup.add(wrap);
  }
  partBox(wellGroup, 0.13, 0.72, 0.13, partMats.iron, 2.52, 2.78, 0); // crank arm hangs off the axle end
  partCyl(wellGroup, 0.06, 0.06, 0.55, partMats.darkWood, 2.78, 2.48, 0, 0, 0, Math.PI / 2, 8); // crank handle
  // Rope from the axle wraps straight down to the bucket over the shaft
  partCyl(wellGroup, 0.04, 0.04, 1.15, new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 1 }), 0.22, 2.52, 0, 0, 0, 0, 6);
  const bucket = new THREE.Group();
  partCyl(bucket, 0.4, 0.31, 0.55, partMats.midWood, 0, 0, 0, 0, 0, 0, 10);
  for (const hy of [-0.17, 0.19]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(hy > 0 ? 0.4 : 0.34, 0.035, 6, 16), partMats.iron);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    bucket.add(hoop);
  }
  const bHandle = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.032, 6, 14, Math.PI), partMats.iron);
  bHandle.position.y = 0.26;
  bucket.add(bHandle);
  bucket.position.set(0.22, 1.66, 0);
  bucket.rotation.z = 0.05;
  wellGroup.add(bucket);
  // Gable roof: two corrugated panels meeting AT the ridge beam, eaves at the
  // post tops' spread, triangular gable boards closing the ends at the posts
  const ridgeY = 4.32, eaveY = 3.52, halfD = 1.85;
  const slopeLen = Math.hypot(halfD, ridgeY - eaveY);
  const slopeA = Math.atan2(ridgeY - eaveY, halfD);
  const gableMat = partMats.darkWood.clone();
  gableMat.side = THREE.DoubleSide;
  for (const sgn of [-1, 1]) {
    const sheet = partBox(wellGroup, 5.05, 0.09, slopeLen + 0.15, partMats.rust,
      0, (ridgeY + eaveY) / 2 + 0.03, sgn * halfD / 2, sgn * slopeA, 0, 0);
    sheet.castShadow = true;
    partBox(wellGroup, 5.05, 0.13, 0.12, partMats.darkWood,
      0, eaveY + 0.02, sgn * (halfD + 0.05), sgn * slopeA, 0, 0); // eave batten
  }
  partBox(wellGroup, 5.2, 0.17, 0.3, partMats.darkWood, 0, ridgeY + 0.05, 0); // ridge beam
  const triShape = new THREE.Shape();
  triShape.moveTo(-halfD, 0); triShape.lineTo(halfD, 0); triShape.lineTo(0, ridgeY - eaveY);
  triShape.closePath();
  for (const px of [-2.05, 2.05]) {
    const gable = new THREE.Mesh(new THREE.ShapeGeometry(triShape), gableMat);
    gable.rotation.y = Math.PI / 2;
    gable.position.set(px, eaveY, 0);
    gable.castShadow = true;
    wellGroup.add(gable);
  }
}
wellGroup.position.set(0, 0.55, 0);
mergePartsByMaterial(wellGroup);
colliders.push({ x: 0, z: 0, r: 3.0 });
sceneTownGroup.add(wellGroup);
registerFlip(wellGroup, 0, 0, false, 4, false, new THREE.Sphere(new THREE.Vector3(0, 2.6, 0), 4.4));

// Static town decor materials (well + spoon) darkened instantly when Town flips behind the camera
const townStaticMats = [];
for (const root of [wellGroup, spoonGroup]) {
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.color) {
      townStaticMats.push({ mat: o.material, base: o.material.color.clone() });
    }
  });
}

// ---- Interactive Streetlamps (light up warmly as the Prince walks close!) ----
// ONE pooled PointLight serves whichever lamp is nearest the Prince —
// twelve always-on point lights would tax every fragment in the scene.
const lampLight = new THREE.PointLight(0xffb85c, 0, 20, 1.6);
scene.add(lampLight);
const streetLamps = [];
function addStreetLamp(x, z) {
  const lg = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 5.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x2f2826, roughness: 0.8 })
  );
  pole.position.y = 2.6;
  pole.castShadow = true;
  lg.add(pole);

  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x55483a });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 10), bulbMat);
  bulb.position.y = 5.4;
  lg.add(bulb);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeSoftCircleTexture(), color: 0xffc98a, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  halo.scale.set(2.2, 2.2, 1);
  halo.position.y = 5.4;
  lg.add(halo);

  lg.position.set(x, 0.55, z);
  sceneTownGroup.add(lg); // lamps belong to Scene A only
  colliders.push({ x, z, r: 0.45 });
  const lampFlip = registerFlip(lg, x, z, false, 3);
  // Each lamp dies at a different point in the world's decay (uneven, organic)
  streetLamps.push({ x, z, bulbMat, halo, flipItem: lampFlip, glow: 0, deathThreshold: 0.1 + Math.random() * 0.8 });
}
for (const z of [-28, -16, -4, 8, 20, 32]) { // Scene A avenue lamps along the whole trail
  addStreetLamp(-7.2, z);
  addStreetLamp(7.2, z);
}

// ---- Loose Fallen Paper Leaves (swirl & scatter when the Prince walks through them!) ----
const leaves = [];
const leafGeo = new THREE.PlaneGeometry(0.58, 0.36);
const leafColors = [0xd48742, 0xc96238, 0xe0b35a, 0x9b7a5e];
for (let i = 0; i < 44; i++) {
  const lmat = new THREE.MeshBasicMaterial({
    color: leafColors[i % leafColors.length],
    side: THREE.DoubleSide
  });
  const leaf = new THREE.Mesh(leafGeo, lmat);
  const lx = (Math.random() - 0.5) * 90;
  const lz = (Math.random() - 0.5) * 68;
  leaf.position.set(lx, 0.67, lz);
  leaf.rotation.x = -Math.PI / 2;
  leaf.rotation.z = Math.random() * Math.PI * 2;
  sceneTownGroup.add(leaf); // sunny-scene fallen leaves (flipped away in the forest)
  registerFlip(leaf, lx, lz, false, 1.5);
  leaves.push({ mesh: leaf, vx: 0, vz: 0, vy: 0 });
}

// (Flip registry handles scene visibility — whole objects only, no slicing)


// ---- 3D GRASS TUFTS & FLOWERS — instanced per 16m cell (fine flip items) ----
{
  const tuftGeo = tuftGeometry(); // merged 3-cone tuft (a tiny part assembly)
  const tuftMat = new THREE.MeshStandardMaterial({ roughness: 1.0 });
  const TUFTS = 430;
  const flowerGeo = new THREE.IcosahedronGeometry(0.13, 1);
  const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const FLOWERS = 330;

  const houseSpots = [
    [-20, -16], [-30, -24], [-31, -6], [20, -16], [30, -24], [31, -6],
    [-14, -32], [14, -32], [-20, 8], [25, 8], [-30, 18], [30, 18],
    [-19, 30], [24, 30], [-14, 40], [22, 40], [0, -36]
  ];
  const clearOfTown = (x, z) => {
    if (Math.abs(x) < 5 || Math.abs(z) < 4.6) return false;                 // avenue + main street
    if (Math.abs(Math.abs(x) - 24) < 3.4 || Math.abs(Math.abs(z) - 23) < 3.2) return false; // side streets
    if (Math.hypot(x, z) < 11) return false;                                // plaza
    if (Math.abs(x - trailX(z)) < 3) return false;                          // winding trail
    for (const [hx, hz] of houseSpots) if (Math.hypot(x - hx, z - hz) < 4.6) return false;
    return true;
  };

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const greens = [0x5d8f3e, 0x6fa34b, 0x84b45e, 0x4f7f36];
  const tuftPl = [];
  let guard = 0;
  while (tuftPl.length < TUFTS && guard++ < 6000) {
    const x = (Math.random() - 0.5) * 124, z = (Math.random() - 0.5) * 88;
    if (!clearOfTown(x, z)) continue;
    tuftPl.push({ x, z, sc: 0.7 + Math.random() * 0.9, ry: Math.random() * Math.PI, col: greens[(Math.random() * greens.length) | 0], sy: 0.8 + Math.random() * 0.6 });
  }
  const flowerCols = [0xffd95e, 0xff9ec4, 0xffffff, 0xc4b5fd, 0xffb27a];
  const stemGeo = new THREE.CylinderGeometry(0.035, 0.05, 0.55, 5);
  stemGeo.translate(0, 0.27, 0);
  const flowerPl = [];
  guard = 0;
  while (flowerPl.length < FLOWERS && guard++ < 3000) {
    const x = (Math.random() - 0.5) * 124, z = (Math.random() - 0.5) * 88;
    if (!clearOfTown(x, z)) continue;
    flowerPl.push({ x, z, sc: 0.7 + Math.random() * 0.7, col: flowerCols[(Math.random() * flowerCols.length) | 0], tilt: (Math.random() - 0.5) * 0.3 });
  }
  // Bucket every blade/flower into a 16m map cell — each cell is its own
  // FINE flip item, so the meadow transforms piece by piece at frame edges.
  const CELL = 16;
  const cells = new Map();
  const cellOf = (x, z) => `${Math.floor((x + 66) / CELL)}:${Math.floor((z + 47) / CELL)}`;
  for (const t of tuftPl) {
    const k = cellOf(t.x, t.z);
    if (!cells.has(k)) cells.set(k, { tufts: [], flowers: [] });
    cells.get(k).tufts.push(t);
  }
  for (const f of flowerPl) {
    const k = cellOf(f.x, f.z);
    if (!cells.has(k)) cells.set(k, { tufts: [], flowers: [] });
    cells.get(k).flowers.push(f);
  }
  for (const [key, cell] of cells) {
    const [ccx, ccz] = key.split(':').map(Number);
    const centerX = -66 + (ccx + 0.5) * CELL, centerZ = -47 + (ccz + 0.5) * CELL;
    const cg = new THREE.Group();
    cg.position.y = 0.62;
    if (cell.tufts.length) {
      const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, cell.tufts.length);
      cell.tufts.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.set(0, t.ry, 0);
        dummy.scale.set(t.sc, t.sc * t.sy, t.sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, col.setHex(t.col));
      });
      inst.count = cell.tufts.length;
      inst.receiveShadow = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      cg.add(inst);
    }
    if (cell.flowers.length) {
      const heads = new THREE.InstancedMesh(flowerGeo, flowerMat, cell.flowers.length);
      const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x5d8a3e, roughness: 1 }), cell.flowers.length);
      cell.flowers.forEach((f, i) => {
        dummy.position.set(f.x, 0.48 * f.sc, f.z);
        dummy.rotation.set(f.tilt, 0, f.tilt);
        dummy.scale.set(f.sc, f.sc * 0.55, f.sc);
        dummy.updateMatrix();
        heads.setMatrixAt(i, dummy.matrix);
        heads.setColorAt(i, col.setHex(f.col));
        dummy.position.set(f.x, 0, f.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(f.sc, f.sc, f.sc);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);
      });
      heads.count = cell.flowers.length;
      stems.count = cell.flowers.length;
      if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
      cg.add(heads, stems);
    }
    sceneTownGroup.add(cg);
    registerFlip(cg, centerX, centerZ, false, 12, false,
      new THREE.Sphere(new THREE.Vector3(centerX, 0.8, centerZ), 12));
  }
}


// ---- SCRAP PROPS — rusty barrels & leaning planks (one fine item per prop) ----
{
  const barrelMats = [partMats.rust, partMats.teal, partMats.cream];
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3e, roughness: 0.95 });
  const propSpots = [
    [-24.5, -12], [-15, -20], [24, -21], [35, -2], [-35, -2], [-24, 12],
    [24, 13], [-15, 27], [15, -28], [-34, 22], [34, 33], [-9, -38],
    [12, 38], [-38, 6], [38, -14], [5, -19]
  ];
  propSpots.forEach(([px, pz], pi) => {
    const rng = rngFor(5000 + pi * 89);
    const pg = new THREE.Group();
    pg.position.set(px, 0.62, pz);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.1, 12), barrelMats[pi % 3]);
    barrel.position.y = 1.05;
    barrel.rotation.y = rng() * Math.PI;
    if (rng() > 0.75) { barrel.rotation.z = Math.PI / 2; barrel.position.y = 0.85; } // toppled
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    pg.add(barrel);
    for (const hy of [-0.68, 0.05, 0.72]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.05, 6, 18), partMats.iron);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      barrel.add(hoop);
    }
    if (rng() > 0.35) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.1, 0.12), plankMat);
      plank.position.set(1.1, 1.35, 0.5);
      plank.rotation.set(0.15, rng() * Math.PI, 0.42);
      plank.castShadow = true;
      pg.add(plank);
    }
    mergePartsByMaterial(pg);
    sceneTownGroup.add(pg);
    colliders.push({ x: px, z: pz, r: 1.2 });
    registerFlip(pg, px, pz, false, 3);
  });
}


// ---- DIORAMA SCENERY: simple trees, layered hills, river,
//      stone-edged path, felt bushes, signpost, hanging paper clouds ----
// (freestanding set-pieces from the reference shot; each side of the
//  transition gets its own registered group so the pixel rule governs all)
const cloudSprites = [];

function addFeltTree(parent, x, z, s, isForest) {
  return makeSimpleTree(parent, x, z, { s, isForest });
}
// Big felt trees framing the opening view + a few through the town
addFeltTree(sceneTownGroup, -15, 16, 1.35, false);
addFeltTree(sceneTownGroup, 13.5, 12, 1.18, false);
addFeltTree(sceneTownGroup, 17, -13, 1.05, false);
addFeltTree(sceneTownGroup, -18, -20, 1.12, false);
// Their midnight counterparts: bare dead giants on the same spots
addFeltTree(sceneForestGroup, -15, 16, 1.35, true);
addFeltTree(sceneForestGroup, 13.5, 12, 1.18, true);
addFeltTree(sceneForestGroup, 6, 29, 1.25, true);
addFeltTree(sceneForestGroup, -12, 23, 1.1, true);
addFeltTree(sceneTownGroup, -7.5, 21, 1.5, false); // cropped by the left frame edge at spawn
addFeltTree(sceneForestGroup, -7.5, 21, 1.5, true);

// Layered pop-up hills along the far edge + sides (cardboard diorama ridges)
function addHills(parent, isForest) {
  const hillMaps = makeFeltMaps('#6f9c4c', ['#87b45e', '#5d8a3e', '#9cc468', '#7fae56']);
  for (const t of [hillMaps.map, hillMaps.normalMap, hillMaps.roughnessMap]) t.repeat.set(6, 3);
  const mat = new THREE.MeshPhysicalMaterial({
    ...hillMaps, roughness: 1,
    color: isForest ? 0x7e93b5 : 0xffffff,
    sheen: 0.8, sheenRoughness: 0.65, sheenColor: new THREE.Color(0xa8d88a)
  });
  // Every hill sits OUTSIDE the playable bounds (x±64, z -42..44) as backdrop.
  // Each hill is its OWN flip item so the backdrop transforms in fine pieces.
  const spots = [
    [-28, -56, 27, 7, 8], [24, -58, 31, 8, 9], [-2, -60, 42, 9, 10],
    [52, -52, 20, 5.5, 7], [-80, -20, 15, 5, 10], [80, -24, 16, 5, 9], [-80, 16, 15, 4.5, 10]
  ];
  const discGeo = new THREE.CylinderGeometry(1, 1.04, 1, 22);
  for (const [hx, hz, sx, sy, sz] of spots) {
    const hg = new THREE.Group();
    const layers = 5;
    for (let li = 0; li < layers; li++) {
      const k = 1 - li * 0.17;
      const disc = new THREE.Mesh(discGeo, mat);
      disc.scale.set(sx * k, sy * 0.3, sz * k);
      disc.position.set(hx + (Math.random() - 0.5) * 1.4, 0.1 + li * sy * 0.22, hz + (Math.random() - 0.5) * 1.1);
      disc.rotation.y = Math.random() * 0.6;
      disc.receiveShadow = true;
      hg.add(disc);
    }
    for (let bi = 0; bi < 3; bi++) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      bush.scale.set(1.6 + Math.random() * 1.4, 0.9, 1.4);
      bush.position.set(hx + (Math.random() - 0.5) * sx * 0.6, sy * 0.92, hz + (Math.random() - 0.5) * sz * 0.5);
      bush.castShadow = true;
      hg.add(bush);
    }
    mergePartsByMaterial(hg);
    parent.add(hg);
    registerFlip(hg, hx, hz, isForest, Math.hypot(sx, sz) * 0.6, false,
      new THREE.Sphere(new THREE.Vector3(hx, sy * 0.5, hz), Math.hypot(sx, sz) * 0.62));
  }
}
addHills(sceneTownGroup, false);
addHills(sceneForestGroup, true);

// (No castle — the Bell Tower house alone marks the north avenue.)

// Speckled dirt texture for the trail discs
function makeDirtTexture(baseCol, speckCol) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseCol; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? speckCol : 'rgba(255,244,214,0.25)';
    ctx.globalAlpha = 0.25 + Math.random() * 0.4;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = 'rgba(90,70,48,0.5)';
    ctx.beginPath();
    ctx.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 1.5 + Math.random() * 2, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Rippled water normal map (wavy height bands -> normals)
const rippleNormalTex = (() => {
  const S = 256;
  const hc = document.createElement('canvas'); hc.width = S; hc.height = S;
  const hx = hc.getContext('2d');
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    const y = Math.random() * S;
    hx.strokeStyle = Math.random() > 0.5 ? 'rgba(215,215,215,0.5)' : 'rgba(45,45,45,0.5)';
    hx.lineWidth = 2 + Math.random() * 3;
    hx.beginPath();
    hx.moveTo(-6, y);
    for (let x = 0; x <= S; x += 16) hx.lineTo(x, y + Math.sin(x * 0.09 + i) * 4 + (Math.random() - 0.5) * 3);
    hx.stroke();
  }
  const t = heightToNormalTexture(hc, 1.4);
  t.repeat.set(3, 3);
  return t;
})();

// River: keyframed bend — close along the right of the opening shot in the
// south, swinging far east behind the houses in the north. Bright by day,
// frozen pale by night, with a plank bridge where it crosses the main street.
const RIVER_KEYS = [[46, 17], [32, 12], [20, 14], [8, 15], [-2, 24], [-12, 36], [-24, 46], [-36, 50], [-46, 46]];
function riverX(z) {
  for (let i = 0; i < RIVER_KEYS.length - 1; i++) {
    const [z1, x1] = RIVER_KEYS[i], [z2, x2] = RIVER_KEYS[i + 1];
    if (z <= z1 && z >= z2) {
      const t = (z1 - z) / (z1 - z2);
      const sm = 0.5 - 0.5 * Math.cos(t * Math.PI);
      return x1 + (x2 - x1) * sm;
    }
  }
  return z > 0 ? RIVER_KEYS[0][1] : RIVER_KEYS[RIVER_KEYS.length - 1][1];
}
// Painted felt-water texture: deep blue-teal washes with wavy current
// streaks baked in (matte like the rest of the diorama — never glossy plastic)
function makeWaterTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#3a8cc4'); g.addColorStop(0.5, '#2f7fb8'); g.addColorStop(1, '#357aa8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  const R = Math.random;
  // depth washes
  for (let i = 0; i < 40; i++) {
    const x = R() * 256, y = R() * 256, r = 20 + R() * 70;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, i % 2 ? 'rgba(24,90,140,0.35)' : 'rgba(110,180,225,0.28)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // current streaks flowing along V
  for (let i = 0; i < 110; i++) {
    const x = R() * 256, y = R() * 256, len = 14 + R() * 42;
    ctx.strokeStyle = i % 3 ? 'rgba(165,215,245,0.4)' : 'rgba(20,70,115,0.35)';
    ctx.lineWidth = 1.4 + R() * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (R() - 0.5) * 7, y + len / 2, x + (R() - 0.5) * 4, y + len);
    ctx.stroke();
  }
  // tiny foam flecks
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = 'rgba(240,250,255,0.5)';
    ctx.fillRect(R() * 256, R() * 256, 1.6, 1.1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
const waterTex = makeWaterTexture();

function addRiver(parent, isForest) {
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    normalMap: rippleNormalTex, normalScale: new THREE.Vector2(0.35, 0.35),
    color: isForest ? 0xa9c0d8 : 0xffffff,
    roughness: isForest ? 0.82 : 0.66, metalness: 0.02,
    transparent: true, opacity: 0.97, envMapIntensity: 0.45,
    vertexColors: true, depthWrite: false
  });
  const bankMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const streakMat = new THREE.MeshBasicMaterial({
    color: isForest ? 0xe8f4ff : 0xd6efff, transparent: true, opacity: 0.5, depthWrite: false
  });
  const y = isForest ? 0.652 : 0.645;
  const CHUNKS = 8, span = 92 / CHUNKS;
  for (let ci = 0; ci < CHUNKS; ci++) {
    const z0 = -46 + ci * span, z1 = z0 + span, zc = (z0 + z1) / 2;
    const g = new THREE.Group();
    const rng = rngFor(31000 + ci * 77); // A/B banks share placements
    // Continuous ribbon strip for this chunk (overlapping seams hidden by banks)
    const zs = [];
    for (let z = z0 - 1.6; z <= z1 + 1.61; z += 1.5) zs.push(z);
    const positions = [], uvs = [], indices = [], colors = [];
    zs.forEach((z, si) => {
      const x = riverX(z);
      positions.push(x - 3.3, y, z, x + 3.3, y, z);
      const v = (z + 46) / 6;
      uvs.push(0, v, 1, v);
      // alpha feather at chunk ends so neighbouring chunks dissolve together
      const aEnd = Math.min(1, Math.max(0, (z - (z0 - 1.6)) / 1.6)) *
                   Math.min(1, Math.max(0, ((z1 + 1.6) - z) / 1.6));
      colors.push(1, 1, 1, aEnd * 0.92, 1, 1, 1, aEnd * 0.92);
      if (si > 0) {
        const a = (si - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const ribbon = new THREE.Mesh(geo, waterMat);
    ribbon.receiveShadow = true;
    ribbon.renderOrder = 2;
    g.add(ribbon);

    // Bank stones: jittered cobbles pinning both edges (seeded, same both sides)
    const bankSpots = [];
    for (let z = z0; z < z1; z += 1.9) {
      for (const sgn of [-1, 1]) {
        bankSpots.push([riverX(z) + sgn * (3.5 + rng() * 0.4) + (rng() - 0.5) * 0.3, z + (rng() - 0.5) * 0.8, 0.65 + rng() * 0.7]);
      }
    }
    const banks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.46, 0), bankMat, bankSpots.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const bankCols = isForest ? [0x8b98a8, 0xaebdcf, 0x76879c, 0xc3d2e4] : [0x9aa0a4, 0xb8ac94, 0x7f8b99, 0xa89a84];
    bankSpots.forEach(([sx, sz, sc], i) => {
      dummy.position.set(sx, y + 0.1, sz);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dummy.scale.set(sc, sc * 0.55, sc);
      dummy.updateMatrix();
      banks.setMatrixAt(i, dummy.matrix);
      banks.setColorAt(i, col.setHex(bankCols[i % 4]));
    });
    banks.receiveShadow = true;
    if (banks.instanceColor) banks.instanceColor.needsUpdate = true;
    g.add(banks);

    // Thin current streaks (painted dashes on the surface — not discs)
    const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.15), streakMat, 7);
    for (let i = 0; i < 7; i++) {
      const sz2 = z0 + rng() * span;
      const slope = (riverX(sz2 + 1.5) - riverX(sz2 - 1.5)) / 3;
      dummy.position.set(riverX(sz2) + (rng() - 0.5) * 4.2, y + 0.02, sz2);
      dummy.rotation.set(-Math.PI / 2, 0, -Math.atan(slope));
      dummy.scale.set(0.8 + rng() * 1.1, 1, 1);
      dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    g.add(streaks);

    // Plank bridge in the chunk that crosses the main street (z ~ -1):
    // stone abutments, beams, cambered planks seated on the beams, rail posts
    if (z0 <= -1 && z1 > -1) {
      const bx = riverX(-1);
      for (const sgn of [-1, 1]) {
        partBox(g, 1.7, 0.95, 4.6, partMats.stoneDark, bx + sgn * 4.7, 0.72, -1);
      }
      for (const sgn of [-1, 1]) {
        partBox(g, 10.2, 0.26, 0.3, partMats.darkWood, bx, 1.02, -1 + sgn * 1.35);
        partBox(g, 10.2, 0.14, 0.16, partMats.midWood, bx, 2.05, -1 + sgn * 1.55);
        for (const px of [-4.3, -1.5, 1.5, 4.3]) {
          partBox(g, 0.18, 1.15, 0.18, partMats.darkWood, bx + px, 1.55, -1 + sgn * 1.55);
        }
      }
      for (let i = 0; i < 7; i++) {
        const camber = 1.22 - Math.pow(Math.abs(i - 3), 2) * 0.018;
        partBox(g, 10.4, 0.15, 0.62, partMats.midWood, bx, camber, -1 - 1.95 + i * 0.65, 0, (rng() - 0.5) * 0.02, 0);
      }
    }

    mergePartsByMaterial(g); // instanced banks/streaks stay instanced
    parent.add(g);
    registerFlip(g, riverX(zc), zc, isForest, 9, false,
      new THREE.Sphere(new THREE.Vector3(riverX(zc), 0.65, zc), 8.8));
  }
}
addRiver(sceneTownGroup, false);
addRiver(sceneForestGroup, true);

// Stone borders along the winding trail (instanced, one item per scene)
function addTrailStones(parent, isForest) {
  const geo = new THREE.DodecahedronGeometry(0.44, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const dayCols = [0x9aa0a4, 0xb8ac94, 0x7f8b99, 0xa89a84];
  const nightCols = [0x8b98a8, 0xaebdcf, 0x76879c, 0xc3d2e4];
  const CHUNKS = 8, span = 92 / CHUNKS;
  for (let ci = 0; ci < CHUNKS; ci++) {
    const z0 = -46 + ci * span, z1 = z0 + span, zc = (z0 + z1) / 2;
    const rng = rngFor(77000 + ci * 31); // same stones both sides
    const spots = [];
    for (let z = z0; z < z1; z += 1.7) {
      for (const sgn of [-1, 1]) {
        spots.push([trailX(z) + sgn * 2.75 + (rng() - 0.5) * 0.3, z + (rng() - 0.5) * 0.6, 0.75 + rng() * 0.6, rng() * 3]);
      }
    }
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    spots.forEach(([sx, sz, sc, rr], i) => {
      dummy.position.set(sx, 0.1, sz);
      dummy.rotation.set(rr, rr * 1.7, rr * 0.6);
      dummy.scale.set(sc, sc * 0.55, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, col.setHex((isForest ? nightCols : dayCols)[i % 4]));
    });
    inst.receiveShadow = true;
    inst.castShadow = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    const g = new THREE.Group();
    g.position.y = 0.62;
    g.add(inst);
    parent.add(g);
    registerFlip(g, trailX(zc), zc, isForest, 9, false,
      new THREE.Sphere(new THREE.Vector3(trailX(zc), 0.7, zc), 8.5));
  }
}
addTrailStones(sceneTownGroup, false);
addTrailStones(sceneForestGroup, true);

// Felt bushes hugging the path, plaza and house corners (shared transforms)
{
  const spots = [];
  for (let z = -42; z <= 42; z += 3.4) {
    for (const sgn of [-1, 1]) {
      if (Math.random() > 0.35) spots.push([trailX(z) + sgn * (4 + Math.random() * 2.2), z + (Math.random() - 0.5) * 2]);
    }
  }
  for (const [hx, hz] of [[-20, -16], [20, -16], [-14, -32], [14, -32], [-20, 8], [20, 8], [-19, 30], [19, 30], [0, -36]]) {
    spots.push([hx + (Math.random() > 0.5 ? 4.4 : -4.4), hz + (Math.random() - 0.5) * 5]);
  }
  const bushGeo = jitterGeometry(new THREE.IcosahedronGeometry(1, 2), 0.15);
  function buildBushes(parent, isForest) {
    const mat = new THREE.MeshPhysicalMaterial({
      ...feltLeafMaps, roughness: 1,
      color: isForest ? 0x5d718c : 0xffffff,
      sheen: 0.9, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xaed890)
    });
    const BLOBS = 5;
    const dayCols = [0x7fae56, 0x6d9c4a, 0x93bd68, 0x5d8a3e];
    const nightCols = [0x51627a, 0x46586e, 0x5f7089, 0x3e4f66];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    // One registered item per bush cluster (fine-grained flips)
    for (const [bx, bz] of spots) {
      const rng = rngFor(treeSeedFor(bx, bz));
      const inst = new THREE.InstancedMesh(bushGeo, mat, BLOBS);
      for (let k = 0; k < BLOBS; k++) {
        const sc = 0.5 + rng() * 0.65;
        dummy.position.set((rng() - 0.5) * 1.5, 0.3 * sc + rng() * 0.25, (rng() - 0.5) * 1.5);
        dummy.rotation.set(rng() * 0.6, rng() * Math.PI, rng() * 0.6);
        dummy.scale.set(sc, sc * 0.72, sc);
        dummy.updateMatrix();
        inst.setMatrixAt(k, dummy.matrix);
        inst.setColorAt(k, col.setHex((isForest ? nightCols : dayCols)[k % 4]));
      }
      inst.castShadow = true;
      inst.receiveShadow = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      const g = new THREE.Group();
      g.position.set(bx, 0.62, bz);
      g.add(inst);
      parent.add(g);
      registerFlip(g, bx, bz, isForest, 3);
    }
  }
  buildBushes(sceneTownGroup, false);
  buildBushes(sceneForestGroup, true);
}

// Blank arrow signpost by the path (symbols only — never words)
function addSignpost(parent, isForest) {
  const g = new THREE.Group();
  const woodMat = isForest ? partMats.darkWood : partMats.midWood;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.6, 8), woodMat);
  post.position.y = 1.8;
  post.castShadow = true;
  g.add(post);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 8), woodMat);
  cap.position.y = 3.85;
  g.add(cap);

  function arrowBoard(len) {
    const g = new THREE.Group();
    // Three horizontal planks with gaps, arrow tip as a flat prism at the end
    for (let pi = 0; pi < 3; pi++) {
      partBox(g, len - 0.55, 0.17, 0.09, pi % 2 ? partMats.darkWood : partMats.midWood,
        -0.28, 0.19 - pi * 0.19, 0);
    }
    const tipShape = new THREE.Shape();
    tipShape.moveTo(-0.28, -0.26); tipShape.lineTo(0.3, 0); tipShape.lineTo(-0.28, 0.26); tipShape.closePath();
    const tip = new THREE.Mesh(new THREE.ExtrudeGeometry(tipShape, { depth: 0.09, bevelEnabled: false }), partMats.midWood);
    tip.position.set(len / 2 - 0.28, 0, -0.045);
    tip.castShadow = true;
    g.add(tip);
    // carved arrow groove: line + chevron diamond (symbol only)
    const grooveMat = new THREE.MeshBasicMaterial({ color: 0x2c1e12 });
    partBox(g, len * 0.42, 0.06, 0.03, grooveMat, -len * 0.14, 0, 0.06, 0, 0, 0, false);
    partBox(g, 0.17, 0.17, 0.03, grooveMat, len * 0.16, 0, 0.06, 0, 0, Math.PI / 4, false);
    // nail heads through the boards into the post
    for (const nx of [-len * 0.38, 0, len * 0.3]) {
      const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.05, 6), partMats.iron);
      nail.rotation.x = Math.PI / 2;
      nail.position.set(nx, 0, 0.07);
      g.add(nail);
    }
    return g;
  }
  const b1 = arrowBoard(2.3);
  b1.position.set(0.75, 3.15, 0);
  b1.rotation.y = -0.35;
  if (isForest) b1.rotation.z = 0.38; // hangs crooked in the storm
  g.add(b1);
  const b2 = arrowBoard(2.0);
  b2.position.set(-0.65, 2.55, 0.05);
  b2.rotation.y = Math.PI + 0.3;
  if (isForest) b2.rotation.z = -0.5;
  g.add(b2);

  g.position.set(7.6, 0.62, 8.2);
  if (isForest) g.rotation.z = 0.13;
  if (!isForest) colliders.push({ x: 7.6, z: 8.2, r: 0.6 });
  mergePartsByMaterial(g);
  parent.add(g);
  registerFlip(g, 7.6, 8.2, isForest, 3);
}
addSignpost(sceneTownGroup, false);
addSignpost(sceneForestGroup, true);

// Hanging paper clouds drifting over the book (sprites face the camera)
{
  const cloudTex = makeCloudCutoutTexture();
  const spots = [[-38, 33, -72, 17], [30, 41, -78, 20], [58, 30, -24, 14], [-58, 37, -28, 15], [2, 46, -88, 22]];
  for (const [cx2, cy2, cz2, cs] of spots) {
    const smat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.96, depthWrite: false, fog: false });
    const spr = new THREE.Sprite(smat);
    spr.position.set(cx2, cy2, cz2);
    spr.scale.set(cs, cs * 0.48, 1);
    scene.add(spr);
    cloudSprites.push({ sprite: spr, baseX: cx2, phase: Math.random() * 6 });
  }
}


// Layered page/cardboard strata along the south & east edges of the book —
// the stacked-sheet look at the bottom of the reference frame.
{
  const edgeTexC = document.createElement('canvas'); edgeTexC.width = 256; edgeTexC.height = 32;
  const ectx = edgeTexC.getContext('2d');
  ectx.fillStyle = '#c9ae84'; ectx.fillRect(0, 0, 256, 32);
  for (let x = 2; x < 256; x += 9) {
    ectx.fillStyle = 'rgba(80,58,34,0.5)';
    ectx.beginPath(); ectx.ellipse(x + 4, 16, 4, 13, 0, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = 'rgba(255,240,205,0.35)';
    ectx.beginPath(); ectx.ellipse(x + 2, 16, 2, 12, 0, 0, Math.PI * 2); ectx.fill();
  }
  const edgeTex = new THREE.CanvasTexture(edgeTexC);
  edgeTex.colorSpace = THREE.SRGBColorSpace;
  edgeTex.wrapS = THREE.RepeatWrapping;
  edgeTex.repeat.set(10, 1);
  const strataMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 0.95 });
  for (let i = 0; i < 4; i++) {
    const south = new THREE.Mesh(new THREE.BoxGeometry(140 - i * 1.6, 0.42, 1.6), strataMat);
    south.position.set(i * 0.7, -0.15 - i * 0.45, 50.4 + i * 0.55);
    south.receiveShadow = true;
    bookGroup.add(south);
    const east = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.42, 100 - i * 1.6), strataMat);
    east.position.set(70.4 + i * 0.55, -0.15 - i * 0.45, -i * 0.7);
    east.receiveShadow = true;
    bookGroup.add(east);
  }
}

// ---- ENVIRONMENTAL RICHNESS: light shafts, ground mist, glow halos ----
// Fake volumetric sun/moon shafts (additive gradient planes) per scene
function makeShaftTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  const v = ctx.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, 'rgba(255,255,255,0.85)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const h = ctx.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0, 'rgba(255,255,255,0)');
  h.addColorStop(0.5, 'rgba(255,255,255,1)');
  h.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(c);
}
const shaftTex = makeShaftTexture();
const sunShaftMat = new THREE.MeshBasicMaterial({
  map: shaftTex, color: 0xffe9bb, transparent: true, opacity: 0.11,
  blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const moonShaftMat = new THREE.MeshBasicMaterial({
  map: shaftTex, color: 0x9db8e8, transparent: true, opacity: 0.15,
  blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
function addLightShafts(parent, mat, isForest, spots) {
  for (const [sx, sz, w, tilt] of spots) {
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w, 36), mat);
    shaft.position.set(sx, 15, sz);
    shaft.rotation.set(0, Math.random() * Math.PI, tilt);
    shaft.renderOrder = 5;
    parent.add(shaft);
    registerFlip(shaft, sx, sz, isForest, 5, false, new THREE.Sphere(new THREE.Vector3(sx, 15, sz), 19));
  }
}
addLightShafts(sceneTownGroup, sunShaftMat, false, [[-14, -8, 5, 0.5], [10, -20, 4, 0.55], [-22, 14, 6, 0.45], [18, 22, 4.5, 0.5], [-6, 28, 5, 0.5], [24, -2, 4, 0.55]]);
addLightShafts(sceneForestGroup, moonShaftMat, true, [[-12, -14, 5, -0.4], [14, -24, 6, -0.45], [-18, 18, 5, -0.4], [16, 26, 5, -0.5], [-8, 34, 4, -0.4], [8, 8, 4, -0.45]]);

// Drifting ground mist in the midnight forest
function makeMistTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 64, 4, 128, 64, 120);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  return new THREE.CanvasTexture(c);
}
const mistTex = makeMistTexture();
const mistMat = new THREE.MeshBasicMaterial({ map: mistTex, color: 0xafc4de, transparent: true, opacity: 0.17, depthWrite: false });
const mistPlanes = [];
for (const [mx, mz] of [[-16, -10], [14, -26], [-20, 20], [18, 30], [-6, 38], [10, 6], [-24, -30]]) {
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), mistMat);
  mist.rotation.x = -Math.PI / 2;
  mist.position.set(mx, 1.3, mz);
  mist.renderOrder = 4;
  sceneForestGroup.add(mist);
  registerFlip(mist, mx, mz, true, 14, false, new THREE.Sphere(new THREE.Vector3(mx, 1.3, mz), 17));
  mistPlanes.push({ mesh: mist, baseX: mx, phase: Math.random() * Math.PI * 2 });
}

// Glow halo at the witch's windows
const witchHaloTex = makeSoftCircleTexture();
for (const wx of [-1.9, 1.9]) {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: witchHaloTex, color: 0xffb85c, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  halo.scale.set(5, 5, 1);
  halo.position.set(wx, 2.7, 3.12);
  witchEntry.pivot.add(halo);
}
witchEntry.pivot.traverse((o) => { o.userData._transitionItemOwner = witchEntry.flipItem; });

// Contact shadow blob under the Prince (grounds the sprite in both scenes)
const princeBlob = new THREE.Mesh(
  new THREE.CircleGeometry(1.5, 20),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
);
princeBlob.rotation.x = -Math.PI / 2;
princeBlob.renderOrder = 1;
p1.add(princeBlob);

// ---- COLOR GRADING POST-PROCESS (sunny warm <-> midnight teal, driven by flip progress) ----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.12, 0.5, 0.85);
composer.addPass(bloomPass);
const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uMix: { value: 0 },
    uTime: { value: 0 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uMix;
    uniform float uTime;
    varying vec2 vUv;
    float hashGrain(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 cdir = vUv - 0.5;
      float distC = length(cdir) * 1.35;
      float edge = smoothstep(0.35, 1.0, distC);
      // Midnight chromatic fringe bleeding in from the frame edges
      vec2 ca = cdir * edge * 0.016 * uMix;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - ca).b;
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      // Saturation: sunny punchy <-> midnight drained
      col = mix(vec3(lum), col, mix(1.06, 0.78, uMix));
      // Split-toning: warm shadows/gold highlights by day, teal shadows/blue highlights by night
      vec3 shadowTint = mix(vec3(1.05, 0.98, 0.87), vec3(0.60, 0.82, 1.14), uMix);
      vec3 highTint = mix(vec3(1.04, 1.01, 0.92), vec3(0.84, 0.92, 1.10), uMix);
      col *= mix(shadowTint, highTint, smoothstep(0.08, 0.95, lum));
      // Contrast curve deepens at midnight
      float lum2 = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum2), col, mix(1.02, 1.18, uMix));
      // Golden sun bloom lift by day; cold shadow lift by night
      col += vec3(0.020, 0.012, 0.0) * (1.0 - uMix) * pow(max(lum2, 0.0), 2.0);
      col += vec3(0.010, 0.018, 0.042) * uMix * (1.0 - lum2);
      // Vignette: gentle by day, closing in at midnight
      col *= 1.0 - edge * mix(0.12, 0.50, uMix);
      // Film grain: clean by day, gritty storm-night
      float grain = hashGrain(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 17.0);
      col += (grain - 0.5) * mix(0.012, 0.055, uMix);
      gl_FragColor = vec4(col, 1.0);
    }
  `
});
composer.addPass(gradePass);
composer.addPass(new OutputPass());



// Solid set-piece colliders are registered by each builder (houses, trees,
// well, lamps, props, markers); the NPC herself is the last one.
colliders.push({ x: 0, z: -43, r: 0.9 }); // the NPC herself

// ---- Main Loop ----
const clock = new THREE.Clock();
let spoonShown = false;

function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

// 3D puppet walk cycle: yaw-yoked body, swinging plush limbs, breathing idle
let walkPhase = 0;
let swingAmt = 0;
let spritePrevFacing = 0;
let spriteLean = 0;
function updatePrinceSprite(dt, isMoving, t) {
  swingAmt += ((isMoving ? 1 : 0) - swingAmt) * Math.min(1, dt * 5);
  // stride cadence scaled by how fully he's walking (ramp without skating)
  walkPhase += dt * 15 * (0.35 + 0.65 * swingAmt) * (isMoving ? 1 : 0);

  // cylindrical billboard: the paper puppet always faces the camera
  princeRig.billboard.rotation.y = Math.atan2(
    camera.position.x - prince.position.x, camera.position.z - prince.position.z);

  // pick the drawn angle from facing-vs-camera (hysteresis avoids flicker
  // on the diagonals)
  const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
  const rightX = Math.cos(camYaw), rightZ = -Math.sin(camYaw);
  const fx = Math.sin(princeFacing), fz = Math.cos(princeFacing);
  const dotF = fx * fwdX + fz * fwdZ;
  const dotR = fx * rightX + fz * rightZ;
  let desired = princeRig.angle;
  if (dotF > 0.5) desired = 'back';
  else if (dotF < -0.5) desired = 'front';
  else if (Math.abs(dotF) < 0.35) desired = dotR >= 0 ? 'right' : 'left';
  if (desired !== princeRig.angle) {
    princeRig.angle = desired;
    princeRig.mat.map = princeRig.tex[desired];
  }

  // paper-puppet turn lean: tips into quick turns, settles back level
  let dYaw = princeFacing - spritePrevFacing;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  spritePrevFacing = princeFacing;
  const leanTarget = THREE.MathUtils.clamp(-dYaw / Math.max(dt, 0.001) * 0.045, -0.16, 0.16);
  spriteLean += (leanTarget - spriteLean) * Math.min(1, dt * 7);

  // stride bob peaks as the legs pass; gentle rock + squash; idle breathing
  const bobWave = (1 + Math.cos(walkPhase * 2)) / 2; // 1 at passing, 0 at plant extremes
  princeRig.pivot.position.y = bobWave * 0.09 * swingAmt;
  princeRig.pivot.rotation.z = Math.sin(walkPhase) * 0.05 * swingAmt + spriteLean;
  princeRig.pivot.rotation.x = 0.035 * swingAmt;
  const breathe = Math.sin(t * 2.2) * 0.008 * (1 - swingAmt);
  const squashY = 1 - 0.035 * (1 - bobWave) * swingAmt + breathe;
  princeRig.pivot.scale.set(1 / Math.sqrt(squashY), squashY, 1);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  // Storm gust from the swap decays away over ~2 seconds
  gust *= Math.exp(-dt * 1.4);
  if (gust < 0.001) gust = 0;

  // Flip whatever has been behind the camera, then blend atmosphere by flipped fraction
  updateFlipRegistry();
  updateZoneFlipping();

  // Sun (day) swings to moon (night) and shadows follow the Prince across the map
  {
    const sunOff = new THREE.Vector3(38, 52, 26);
    const moonOff = new THREE.Vector3(-34, 58, -24);
    sunOff.lerp(moonOff, atmosphereMix);
    moon.position.copy(prince.position).add(sunOff);
    moon.target.position.copy(prince.position);
    moon.target.updateMatrixWorld();
    bounce.position.copy(prince.position).add(new THREE.Vector3(-sunOff.x, 16, -sunOff.z));
    bounce.target.position.copy(prince.position);
    bounce.target.updateMatrixWorld();
  }
  lerpState(currentState, targetState, dt);
  applyWorldState(currentState);

  // Gently sway hanging paper stars & cardboard sun — they droop & fade as the world decays
  for (const h of hangingItems) {
    h.obj.position.x = h.baseX + Math.sin(t * 0.9 + h.phase) * h.amp;
    h.obj.position.y = h.baseY - currentState.starDroop * 7;
  }

  // Playable 2.5D Multi-Angle Little Knight Prince (one continuous Chapter I world)
  if (started) {
    let inputX = 0, inputZ = 0;
    if (keys['a'] || keys['arrowleft']) inputX -= 1;
    if (keys['d'] || keys['arrowright']) inputX += 1;
    if (keys['w'] || keys['arrowup']) inputZ += 1;
    if (keys['s'] || keys['arrowdown']) inputZ -= 1;

    if (inputX !== 0 || inputZ !== 0) {
      // Camera-relative third-person movement vectors on XZ plane
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);

      let mx = fwdX * inputZ + rightX * inputX;
      let mz = fwdZ * inputZ + rightZ * inputX;
      const len = Math.hypot(mx, mz) || 1;
      mx /= len;
      mz /= len;

      const speed = 10.5;
      prince.position.x = Math.max(-64.0, Math.min(64.0, prince.position.x + mx * speed * dt));
      prince.position.z = Math.max(-42.0, Math.min(44.0, prince.position.z + mz * speed * dt));
      // Solid set-pieces push the Prince out (he must not clip through houses/trees)
      for (const c of colliders) {
        const dx = prince.position.x - c.x, dz = prince.position.z - c.z;
        const rr = c.r + 0.85;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          prince.position.x = c.x + dx / d * rr;
          prince.position.z = c.z + dz / d * rr;
        }
      }
      prince.position.x = Math.max(-64.0, Math.min(64.0, prince.position.x));
      prince.position.z = Math.max(-42.0, Math.min(44.0, prince.position.z));
      princeFacing = Math.atan2(mx, mz);
      prince.position.y = 0.62;
    } else {
      prince.position.y = 0.62;
    }

    // Smooth third-person camera follow
    camTarget.x += (prince.position.x - camTarget.x) * Math.min(1, dt * 6);
    camTarget.z += (prince.position.z - camTarget.z) * Math.min(1, dt * 6);
    updateCamera();

    // (No pop-up folding: every set-piece is always fully assembled;
    //  visibility is governed solely by the fine transition flip state.)

    // Drop alternating footprints as the Prince walks (snow scene only)
    if (isFlippedAt(prince.position.x, prince.position.z) && Math.hypot(prince.position.x - lastFootX, prince.position.z - lastFootZ) > 2.2) {
      dropFootprint(prince.position.x, prince.position.z, princeFacing);
      lastFootX = prince.position.x;
      lastFootZ = prince.position.z;
    }

    // Fade footprints slowly as falling ash/snow fills them back in
    for (let i = footprints.length - 1; i >= 0; i--) {
      const f = footprints[i];
      f.life -= dt * 0.085;
      if (f.life <= 0) {
        p1.remove(f.mesh);
        f.mat.dispose();
        footprints.splice(i, 1);
      } else {
        f.mat.opacity = f.life * 0.72;
      }
    }

    // Streetlamps: warm fairy-tale lanterns that die one by one as the world decays
    let nearestLamp = null, nearestDist = Infinity;
    for (const lamp of streetLamps) {
      const alive = activeScene === 'town' && ZONE_STATES.town[0].lampLevel > lamp.deathThreshold && !lamp.flipItem?.flipped;
      const d = Math.hypot(prince.position.x - lamp.x, prince.position.z - lamp.z);
      const target = alive ? (d < 16 ? 1.4 : 0.45) : 0;
      lamp.glow += (target - lamp.glow) * Math.min(1, dt * 5);
      lamp.bulbMat.color.setHex(alive ? 0xffe6b8 : 0x3a322a);
      if (lamp.halo) lamp.halo.material.opacity = lamp.glow * 0.17;
      if (d < nearestDist) { nearestDist = d; nearestLamp = lamp; }
    }
    if (nearestLamp && nearestLamp.glow > 0.03 && nearestDist < 18) {
      lampLight.position.set(nearestLamp.x, 6.05, nearestLamp.z);
      lampLight.intensity = nearestLamp.glow * (3.4 + Math.sin(t * 9 + nearestLamp.x) * 0.3);
    } else {
      lampLight.intensity = 0;
    }

    // Loose fallen paper leaves scatter & swirl when the Prince walks through them
    for (const lf of leaves) {
      const dx = lf.mesh.position.x - prince.position.x;
      const dz = lf.mesh.position.z - prince.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.2 && dist > 0.01) {
        const push = (4.2 - dist) * 5.0 * dt;
        lf.vx += (dx / dist) * push;
        lf.vz += (dz / dist) * push;
        lf.vy = Math.max(lf.vy, 1.8);
      }
      lf.mesh.position.x += lf.vx * dt;
      lf.mesh.position.z += lf.vz * dt;
      lf.mesh.position.y = Math.max(0.67, lf.mesh.position.y + lf.vy * dt);
      if (lf.mesh.position.y > 0.67) {
        lf.vy -= 4.8 * dt;
        lf.mesh.rotation.z += dt * 4.5;
      } else {
        lf.vy = 0;
      }
      lf.vx *= 0.94;
      lf.vz *= 0.94;
    }

    updatePrinceSprite(dt, inputX !== 0 || inputZ !== 0, t);

    // Symbol reaction near the giant black-bottomed spoon
    const distSpoon = prince.position.distanceTo(spoonGroup.position);
    if (distSpoon < 6.5 && !spoonShown) {
      spoonShown = true;
      showSymbol('flame', 2600);
    } else if (distSpoon >= 7.5) {
      spoonShown = false;
    }

    // INTERACT with the NPC at the far end — the mask lifts behind the camera
    const distNpc = Math.hypot(prince.position.x - npcGroup.position.x, prince.position.z - npcGroup.position.z);
    if (distNpc < 5.0 && activeScene === 'town' && !swapTriggered) {
      triggerSceneSwap();
    }

    // The White Stone (milk tooth) rests on the forest path before the witch's fence
    const distStone = Math.hypot(prince.position.x - whiteStone.position.x, prince.position.z - whiteStone.position.z);
    if (whiteStone.userData.flipItem && whiteStone.userData.flipItem.flipped && distStone < 4.2 && !stoneShown) {
      stoneShown = true;
      showSymbol('tooth', 3000);
      setTimeout(() => { stoneShown = false; }, 3500);
    }

    const headPos = new THREE.Vector3(prince.position.x, prince.position.y + 3.7, prince.position.z);
    headPos.project(camera);
    symbolBubble.style.left = `${(headPos.x * 0.5 + 0.5) * 100}%`;
    symbolBubble.style.top = `${(-headPos.y * 0.5 + 0.5) * 100}%`;
  }

  if (started) {
    whiteStone.rotation.y = t * 0.8;
    whiteStone.position.y = 2.4 + Math.sin(t * 2.4) * 0.25;
  }

  // The NPC sways in the storm wind, lantern flickering, until the swap takes her
  if (npcGroup.visible) {
    npcSprite.position.y = 2.55 + Math.sin(t * 1.4) * 0.07;
    npcSprite.material.rotation = Math.sin(t * 0.9) * 0.03;
    npcLight.intensity = 7 + Math.sin(t * 9.3) * 1.1 + Math.sin(t * 23) * 0.5;
    npcRing.material.opacity = 0.28 + Math.sin(t * 2.6) * 0.1;
  }

  // STORM: flakes fall fast, slant with the wind, and follow the Prince
  ashPoints.position.set(prince.position.x, 0, prince.position.z);
  const attr = ashGeo.getAttribute('position');
  const pSpeed = currentState.particleSpeed * (1 + gust * 0.8);
  const windX = -6.5 - gust * 9; // driving sideways blast
  const windZ = 2.2;
  for (let i = 0; i < count; i++) {
    let y = attr.getY(i) + pSpeed * dt;
    if (y < 0) y = 17;
    if (y > 17) y = 0;
    attr.setY(i, y);
    let x = attr.getX(i) + (windX + Math.sin(t * 0.9 + i * 1.7) * 1.6) * dt;
    if (x > 26) x = -26;
    if (x < -26) x = 26;
    attr.setX(i, x);
    let z = attr.getZ(i) + windZ * dt;
    if (z > 26) z = -26;
    if (z < -26) z = 26;
    attr.setZ(i, z);
  }
  attr.needsUpdate = true;

  // Petals: slow sunny drift, swirling sideways, gone by midnight
  petalPoints.position.set(prince.position.x, 0, prince.position.z);
  const pAttr = petalGeo.getAttribute('position');
  for (let i = 0; i < petalCount; i++) {
    let y = pAttr.getY(i) - 0.75 * dt;
    if (y < 0) y = 13;
    pAttr.setY(i, y);
    let x = pAttr.getX(i) + (Math.sin(t * 0.7 + i * 2.3) * 1.4 + 0.8) * dt;
    if (x > 26) x = -26; if (x < -26) x = 26;
    pAttr.setX(i, x);
    let z = pAttr.getZ(i) + Math.cos(t * 0.5 + i * 1.1) * 0.9 * dt;
    if (z > 26) z = -26; if (z < -26) z = 26;
    pAttr.setZ(i, z);
  }
  pAttr.needsUpdate = true;

  // Post: grade follows flip progress; shafts breathe; mist drifts; Prince contact shadow
  gradePass.uniforms.uMix.value = atmosphereMix;
  gradePass.uniforms.uTime.value = t;
  bloomPass.strength = 0.12 + atmosphereMix * 0.18 + gust * 0.18;
  sunShaftMat.opacity = 0.10 + Math.sin(t * 0.6) * 0.02;
  moonShaftMat.opacity = 0.11 + Math.sin(t * 0.45 + 2.0) * 0.03;
  for (const m of mistPlanes) {
    m.mesh.position.x = m.baseX + Math.sin(t * 0.07 + m.phase) * 3.5;
  }
  princeBlob.position.set(prince.position.x, 0.68, prince.position.z);
  const blobSquash = 1 + Math.sin(t * 12) * 0.06;
  princeBlob.scale.set(blobSquash, blobSquash, 1);
  for (const cs of cloudSprites) cs.sprite.position.x = cs.baseX + Math.sin(t * 0.05 + cs.phase) * 3.2;

  composer.render();
}
// Pre-warm shaders/textures for BOTH scenes + the transition ID pass now
// (behind the cover screen), so flipping to Scene B can never hitch.
try {
  sceneForestGroup.visible = true;
  renderer.compile(scene, camera);
  sceneTransition.warmup(camera, renderer, scene);
  sceneForestGroup.visible = false;
} catch (e) { /* best effort */ }

animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
