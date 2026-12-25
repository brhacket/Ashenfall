import * as THREE from 'three';

// All textures are painted procedurally on canvas at boot — the game ships zero image assets.
function makeTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);

function speckle(g, w, h, n, colors, sMax = 2.4, alpha = 0.5) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    g.globalAlpha = Math.random() * alpha;
    const s = rnd(0.5, sMax);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.globalAlpha = 1;
}
function cracks(g, w, h, n, color = 'rgba(12,12,16,0.55)') {
  g.strokeStyle = color; g.lineWidth = 1.1;
  for (let i = 0; i < n; i++) {
    let x = Math.random() * w, y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y);
    const segs = 3 + (Math.random() * 5 | 0);
    for (let s = 0; s < segs; s++) { x += rnd(-26, 26); y += rnd(-26, 26); g.lineTo(x, y); }
    g.stroke();
  }
}

export const TEX = {
  floor: makeTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2e3138'; g.fillRect(0, 0, w, h);
    const cell = w / 4;
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      const l = rnd(-7, 9);
      g.fillStyle = `rgb(${66 + l},${70 + l},${79 + l})`;
      const off = (ty % 2) * cell * 0.5;
      g.fillRect(tx * cell + ((tx * cell + off) % w >= w ? -cell : 0), ty * cell, cell, cell);
      g.fillRect((tx * cell + off) % w, ty * cell, cell, cell);
      g.strokeStyle = '#191b1f'; g.lineWidth = 4;
      g.strokeRect(tx * cell + ((tx * cell + off) % w >= w ? -cell : 0) + 2, ty * cell + 2, cell - 4, cell - 4);
      g.strokeRect((tx * cell + off) % w + 2, ty * cell + 2, cell - 4, cell - 4);
    }
    for (let i = 0; i < 26; i++) { // ash / damp stains
      const x = Math.random() * w, y = Math.random() * h, r = rnd(20, 90);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() > 0.35;
      gr.addColorStop(0, dark ? 'rgba(16,16,20,0.28)' : 'rgba(120,116,100,0.13)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    speckle(g, w, h, 2600, ['#454a54', '#22242a', '#585d66', '#31353d']);
    cracks(g, w, h, 30);
  }),

  wall: makeTex(512, 512, (g, w, h) => {
    g.fillStyle = '#26282e'; g.fillRect(0, 0, w, h);
    const bh = 64, bw = 128;
    for (let row = 0; row < h / bh; row++) {
      const off = (row % 2) * bw * 0.5;
      for (let col = -1; col < w / bw + 1; col++) {
        const l = rnd(-9, 10);
        g.fillStyle = `rgb(${74 + l},${77 + l},${86 + l})`;
        g.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
        g.fillStyle = 'rgba(255,255,255,0.05)';
        g.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, 5);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(col * bw + off + 3, row * bh + bh - 9, bw - 6, 6);
      }
    }
    for (let i = 0; i < 14; i++) { // grime streaks
      const x = Math.random() * w;
      const gr = g.createLinearGradient(x, 0, x, h);
      gr.addColorStop(0, 'rgba(10,10,12,0.22)'); gr.addColorStop(1, 'rgba(10,10,12,0)');
      g.fillStyle = gr; g.fillRect(x, 0, rnd(6, 30), h);
    }
    speckle(g, w, h, 2200, ['#3c3f47', '#1e2025', '#4d5158']);
    cracks(g, w, h, 18);
  }),

  metal: makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9aa1ab'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { // scratches & brushed lines
      g.strokeStyle = Math.random() > 0.5 ? 'rgba(230,235,242,0.16)' : 'rgba(52,56,64,0.18)';
      g.lineWidth = rnd(0.5, 1.4);
      const x = Math.random() * w, y = Math.random() * h, len = rnd(8, 70);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-4, 4), y + len); g.stroke();
    }
    for (let i = 0; i < 26; i++) { // rust bloom
      const x = Math.random() * w, y = Math.random() * h, r = rnd(4, 22);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(128,74,40,0.35)'); gr.addColorStop(1, 'rgba(128,74,40,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    speckle(g, w, h, 700, ['#7d848e', '#b4bac2'], 1.6, 0.4);
  }),

  cloth: makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b5aa9c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(60,52,40,0.10)'; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(255,250,240,0.07)'; g.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 18; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = rnd(14, 60);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(70,58,44,0.18)'); gr.addColorStop(1, 'rgba(70,58,44,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    speckle(g, w, h, 900, ['#8f8474', '#cdc2b0'], 1.6, 0.5);
  }),

  wood: makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a3826'; g.fillRect(0, 0, w, h);
    const pw = w / 4;
    for (let p = 0; p < 4; p++) {
      const l = rnd(-8, 10);
      g.fillStyle = `rgb(${92 + l},${68 + l},${44 + l})`;
      g.fillRect(p * pw + 2, 0, pw - 4, h);
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = `rgba(40,26,14,${rnd(0.12, 0.3)})`;
        g.lineWidth = rnd(0.6, 1.6);
        const x = p * pw + rnd(4, pw - 4);
        g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + rnd(-5, 5), h * 0.33, x + rnd(-5, 5), h * 0.66, x + rnd(-3, 3), h);
        g.stroke();
      }
    }
  }),

  bark: makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#37302a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = Math.random() > 0.5 ? 'rgba(14,11,9,0.5)' : 'rgba(96,84,68,0.35)';
      g.lineWidth = rnd(1, 3.4);
      const x = Math.random() * w;
      g.beginPath(); g.moveTo(x, 0);
      g.bezierCurveTo(x + rnd(-12, 12), h * 0.3, x + rnd(-12, 12), h * 0.7, x + rnd(-8, 8), h);
      g.stroke();
    }
    speckle(g, w, h, 500, ['#241e19', '#4b4238'], 2, 0.5);
  }),

  window: makeTex(256, 384, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const path = () => {
      g.beginPath();
      g.moveTo(18, h - 6); g.lineTo(18, h * 0.38);
      g.quadraticCurveTo(18, 20, w / 2, 14);
      g.quadraticCurveTo(w - 18, 20, w - 18, h * 0.38);
      g.lineTo(w - 18, h - 6); g.closePath();
    };
    path(); g.fillStyle = '#0c0e14'; g.fill();
    g.save(); path(); g.clip();
    const cols = 3, rows = 6, cw = w / cols, ch = h / rows;
    const palette = ['#141b2c', '#1a2338', '#101623', '#3d2b14'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const lit = Math.random() < 0.16;
      g.fillStyle = lit ? '#c07c2a' : palette[(Math.random() * palette.length) | 0];
      g.fillRect(c * cw, r * ch, cw, ch);
      if (lit) { g.fillStyle = 'rgba(255,190,90,0.35)'; g.fillRect(c * cw + 4, r * ch + 4, cw - 8, ch - 8); }
    }
    g.strokeStyle = '#05060a'; g.lineWidth = 5;
    for (let c = 0; c <= cols; c++) { g.beginPath(); g.moveTo(c * cw, 0); g.lineTo(c * cw, h); g.stroke(); }
    for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(0, r * ch); g.lineTo(w, r * ch); g.stroke(); }
    g.restore();
    path(); g.strokeStyle = '#5a564e'; g.lineWidth = 12; g.stroke();
    path(); g.strokeStyle = '#2c2a26'; g.lineWidth = 4; g.stroke();
  }, { repeat: false }),

  rose: makeTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const cols = ['#5e1f2a', '#22335c', '#7a521e', '#14301f', '#4a2a55'];
    for (let ring = 0; ring < 3; ring++) {
      const r0 = 22 + ring * 34, r1 = r0 + 32, n = 8 + ring * 4;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 + ring * 0.4, a1 = ((i + 1) / n) * Math.PI * 2 + ring * 0.4;
        g.fillStyle = cols[((i + ring * 2) % cols.length + cols.length) % cols.length];
        g.beginPath();
        g.arc(cx, cy, r1, a0, a1); g.arc(cx, cy, r0, a1, a0, true);
        g.closePath(); g.fill();
      }
    }
    g.fillStyle = '#8a5a22'; g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.fill();
    g.strokeStyle = '#0a0a0e'; g.lineWidth = 5;
    [22, 56, 90, 124].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); });
    g.strokeStyle = '#4c4842'; g.lineWidth = 10;
    g.beginPath(); g.arc(cx, cy, 122, 0, 7); g.stroke();
  }, { repeat: false }),

  flame: makeTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const blob = (x, y, r, stops, sy = 1.6) => {
      g.save(); g.translate(x, y); g.scale(1, sy);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      stops.forEach(([o, c]) => gr.addColorStop(o, c));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      g.restore();
    };
    blob(w / 2, h * 0.62, 52, [[0, 'rgba(255,120,20,0.55)'], [0.5, 'rgba(255,70,5,0.28)'], [1, 'rgba(255,60,0,0)']], 1.9);
    blob(w / 2 - 16, h * 0.6, 30, [[0, 'rgba(255,170,50,0.6)'], [1, 'rgba(255,120,10,0)']], 1.8);
    blob(w / 2 + 15, h * 0.58, 26, [[0, 'rgba(255,150,40,0.55)'], [1, 'rgba(255,90,0,0)']], 2.0);
    blob(w / 2, h * 0.66, 26, [[0, 'rgba(255,220,150,0.85)'], [0.6, 'rgba(255,160,60,0.45)'], [1, 'rgba(255,120,20,0)']], 1.5);
    blob(w / 2, h * 0.72, 12, [[0, 'rgba(255,250,230,0.95)'], [1, 'rgba(255,200,100,0)']], 1.3);
  }, { repeat: false }),

  glow: makeTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false }),

  smoke: makeTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = rnd(24, w - 24), y = rnd(24, h - 24), r = rnd(10, 34);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(190,200,220,0.10)'); gr.addColorStop(1, 'rgba(190,200,220,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  }, { repeat: false }),
};

export function rep(tex, x, y) {
  const t = tex.clone();
  t.repeat.set(x, y);
  t.needsUpdate = true;
  return t;
}
