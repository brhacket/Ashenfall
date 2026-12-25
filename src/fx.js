import * as THREE from 'three';

// Soft radial blob-shadow texture (contact shadows).
export function makeBlobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Final color-grade pass: split tone, vignette, film grain, edge chromatic aberration.
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float dist2 = dot(d, d);
      float ca = dist2 * 0.0025;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + d * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - d * ca).b;
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      // gentle saturation lift for the golden-hour palette
      col = mix(vec3(lum), col, 1.14);
      lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(0.96, 1.0, 1.07), (1.0 - smoothstep(0.0, 0.55, lum)) * 0.28);
      col = mix(col, col * vec3(1.1, 1.0, 0.9), smoothstep(0.35, 0.9, lum) * 0.22);
      // Gentle S-curve: value contrast first (shadows crush, highlights lift).
      // Blends out above ~1.8 so HDR bloom highlights are never inverted.
      vec3 c01 = clamp(col, vec3(0.0), vec3(1.0));
      col = mix(col, c01 * c01 * (3.0 - 2.0 * c01), 0.35 * (1.0 - smoothstep(0.9, 1.8, col)));
      col *= 1.0 - dist2 * 0.5;
      float gr = hash(uv * vec2(1920.0, 1080.0) + fract(uTime) * 7.31) - 0.5;
      col += gr * 0.012 * (0.4 + 0.6 * (1.0 - lum));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Sword trail ribbon: each frame stores guard->tip segment, builds an additive
// triangle strip with age-faded vertex colors (black = invisible under additive blending).
export class SwordTrail {
  constructor(scene, color, strength = 1, fxList = null) {
    this.strength = strength;
    this.max = 22;
    this.frames = [];
    this.fade = 0;
    this.color = new THREE.Color(color);
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(this.max * 2 * 3), 3);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(this.max * 2 * 3), 3);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    const idx = [];
    for (let i = 0; i < this.max - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
    if (fxList) fxList.push(this.mesh);
  }

  update(anchorA, anchorB, active, dt) {
    if (active && anchorA && anchorB) {
      anchorA.getWorldPosition(this._a);
      anchorB.getWorldPosition(this._b);
      const last = this.frames[this.frames.length - 1];
      if (!last || last.b.distanceToSquared(this._b) > 0.0004) {
        this.frames.push({ a: this._a.clone(), b: this._b.clone() });
        if (this.frames.length > this.max) this.frames.shift();
      }
      this.fade = 1;
    } else {
      this.fade = Math.max(0, this.fade - dt * 3.2);
      if (this.fade <= 0) this.frames.length = 0;
    }
    const n = this.frames.length;
    const pos = this.posAttr.array, col = this.colAttr.array;
    for (let i = 0; i < n; i++) {
      const f = this.frames[i];
      const age = n > 1 ? i / (n - 1) : 1;
      const inten = Math.pow(age, 1.6) * this.fade * this.strength;
      pos[i * 6] = f.a.x; pos[i * 6 + 1] = f.a.y; pos[i * 6 + 2] = f.a.z;
      pos[i * 6 + 3] = f.b.x; pos[i * 6 + 4] = f.b.y; pos[i * 6 + 5] = f.b.z;
      col[i * 6] = this.color.r * inten;
      col[i * 6 + 1] = this.color.g * inten;
      col[i * 6 + 2] = this.color.b * inten;
      col[i * 6 + 3] = this.color.r * inten;
      col[i * 6 + 4] = this.color.g * inten;
      col[i * 6 + 5] = this.color.b * inten;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, (n - 1) * 6));
    this.mesh.visible = n > 1 && this.fade > 0.01;
  }
}
