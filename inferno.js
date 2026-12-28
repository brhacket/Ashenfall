import * as THREE from 'three';

/* ============================================================
   INFERNO — Ashenfall's reusable "burn anything" system.
   ------------------------------------------------------------
   Polished from the test-map script. What it does:
     1. Per-mesh burn shader (chained onto the mesh's existing
        material, so e.g. `paperize` keeps working): a noisy fire
        front spreads in WORLD space from the ignition point,
        chars ahead of itself, flames at the edge and discards
        what has burned away. Folding / billboard motion is fine —
        the front is computed from world position every fragment.
     2. A screen-space fluid sim (WebGL2, float targets) composited
        on an overlay canvas above the game canvas: rising flames,
        smoke, glow warp. Emission points are sampled from each
        mesh's real textured silhouette and re-projected every
        frame, so flames stay glued to the geometry (camera moves
        are compensated via an anchor shift).
     3. Sparks + ash flakes drawn into the sim's scene copy.
     4. Optional chain-spread: burning neighbours can light
        unburned registered meshes they touch.

   Fail-safe: if WebGL2 / float framebuffers / shader compile are
   unavailable, createInferno returns null and the host scene must
   fall back to its own flames. It never throws into the game.

   Usage:
     const inferno = createInferno(renderer, { clickToIgnite:true });
     if (inferno) {
       const entry = inferno.add(mesh);          // patches its material
       inferno.ignite(entry, worldPoint);        // or ignite(mesh, point)
       inferno.resetAll();                       // relight everything
       // each frame, AFTER renderer.render(...):
       inferno.update(camera);
     }

   Ashenfall rule: never register the tooth / tower with inferno —
   some things in the book must not burn.
   ============================================================ */

const INFERNO_DEFAULTS = {
  simW: 480,            /* fluid sim resolution */
  simH: 320,
  iterations: 22,       /* pressure-solve iterations per frame */
  spreadSeconds: 6,     /* seconds for the front to cross a mesh's bounding diagonal */
  samples: 600,         /* emission samples kept per mesh */
  sampleAttempts: 2500, /* rejection-sampling attempts per mesh */
  idleHideSeconds: 5,   /* hide overlay after this long with nothing burning */
  maxSparks: 900,
  maxFlakes: 600,
  clickToIgnite: false, /* pointerdown on a registered mesh lights it */
  chainSpread: true,    /* fire jumps to touching neighbours */
  zIndex: 5             /* overlay canvas stacking */
};

const INFERNO_VERT_HEAD = 'varying vec3 vB;\n';
const INFERNO_FRAG_HEAD = `varying vec3 vB;uniform vec3 bO;uniform float bR,bS;
float bh(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
float bn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+1.),f.x),f.y),f.z);}
`;
const INFERNO_FRAG_TAIL = `
if(bR>0.){
  float d=(bR-distance(vB,bO))/bS+(bn(vB/bS*5.)-.5)*.5+(bn(vB/bS*17.)-.5)*.15;
  if(d>1.)discard;
  gl_FragColor.rgb*=1.-.55*smoothstep(-.35,0.,d);
  if(d>0.){
    vec3 c=mix(vec3(1.,.9,.5),vec3(1.,.3,.02),smoothstep(0.,.1,d));
    c=mix(c,vec3(.09,.06,.05),smoothstep(.1,.35,d));
    c+=vec3(1.,.35,.03)*step(.78,bn(vB/bS*30.))*step(.35,d);
    gl_FragColor.rgb=c;
  }
}`;

let INFERNO_SEQ = 0; /* unique program-cache keys per patched material */

export function createInferno(renderer, opts = {}) {
  const O = { ...INFERNO_DEFAULTS, ...opts };
  const game = renderer.domElement;
  let view = null, gl = null;
  const list = [];              /* entries */
  const byMesh = new Map();     /* mesh -> entry */
  const programs = [], glTextures = [];
  let cam = null, active = true, disposed = false;
  let flakes = [], sparks = [];
  let time = 0, last = performance.now(), idle = 1e9, anchor = null, chainTimer = 0;
  const prevA = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _mid = new THREE.Vector3();
  const _box = new THREE.Box3();

  /* ---------- GL setup (all inside try: fail-safe) ---------- */
  let sc, eg, emitC, pairFns = {}, progFns = {}, divT, emitT, sceneT;
  try {
    view = document.createElement('canvas');
    view.dataset.inferno = '1';
    view.style.cssText = `position:fixed;pointer-events:none;display:none;z-index:${O.zIndex}`;
    game.after(view);
    view.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      console.warn('[inferno] overlay context lost — fluid flames off, scene continues');
      active = false; view.style.display = 'none';
    });
    gl = view.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false });
    if (!gl) throw new Error('WebGL2 unavailable for overlay canvas');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float unavailable');

    sc = document.createElement('canvas');
    eg = sc.getContext('2d');
    emitC = document.createElement('canvas'); emitC.width = O.simW; emitC.height = O.simH;
    const emitG = emitC.getContext('2d');
    emitG.fillStyle = '#000'; emitG.fillRect(0, 0, O.simW, O.simH);

    const W = O.simW, H = O.simH;
    function prog(fsBody) {
      const p = gl.createProgram();
      const shaders = [
        [gl.VERTEX_SHADER, `#version 300 es
        out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,0,1);}`],
        [gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float;in vec2 u;out vec4 o;
        uniform sampler2D V,T,P,D,E,S;uniform float dt,time;uniform vec2 shift;
        const vec2 px=1./vec2(${W}.,${H}.);
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        float fbm(vec2 p){return .55*n(p)+.3*n(p*2.1)+.15*n(p*4.3);}
        ` + fsBody]
      ];
      for (const [type, src] of shaders) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s); gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      programs.push(p);
      return p;
    }
    function tex(float) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
      ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
      glTextures.push(t);
      return t;
    }
    function target() {
      const t = tex(true), f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f };
    }
    const pairOf = () => ({ a: target(), b: target(), swap() { [this.a, this.b] = [this.b, this.a]; } });
    const vel = pairOf(), temp = pairOf(), pres = pairOf(), div = target();
    pairFns = { vel, temp, pres, div };
    emitT = tex(); sceneT = tex();

    function pass(p, out, inputs) {
      gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null);
      gl.viewport(0, 0, out ? O.simW : view.width, out ? O.simH : view.height);
      let unit = 0;
      for (const name in inputs) {
        const v = inputs[name], loc = gl.getUniformLocation(p, name);
        if (typeof v === 'number') gl.uniform1f(loc, v);
        else if (Array.isArray(v)) gl.uniform2f(loc, v[0], v[1]);
        else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(loc, unit++); }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    progFns = {
      vel: prog(`
        float curl(vec2 p){return (texture(V,p+vec2(px.x,0)).y-texture(V,p-vec2(px.x,0)).y-texture(V,p+vec2(0,px.y)).x+texture(V,p-vec2(0,px.y)).x)*.5;}
        void main(){
          vec2 b=u-shift;
          vec2 v=texture(V,b-texture(V,b).xy*dt*px).xy*.983;
          vec4 s=texture(T,b);float c=curl(b);
          vec2 q=vec2(abs(curl(b+vec2(px.x,0)))-abs(curl(b-vec2(px.x,0))),abs(curl(b+vec2(0,px.y)))-abs(curl(b-vec2(0,px.y))));
          q/=length(q)+1e-5;
          v+=vec2(q.y,-q.x)*c*dt*18.;
          v.y+=(s.r*430.+s.g*35.)*dt;
          v.x+=(fbm(u*vec2(16,10)-vec2(0,time*2.5))-.5)*(s.r*520.+s.g*60.)*dt;
          o=vec4(v,0,1);}`),
      div: prog(`void main(){o=vec4(.5*(texture(V,u+vec2(px.x,0)).x-texture(V,u-vec2(px.x,0)).x+texture(V,u+vec2(0,px.y)).y-texture(V,u-vec2(0,px.y)).y),0,0,1);}`),
      jac: prog(`void main(){o=vec4((texture(P,u+vec2(px.x,0)).x+texture(P,u-vec2(px.x,0)).x+texture(P,u+vec2(0,px.y)).x+texture(P,u-vec2(0,px.y)).x-texture(D,u).x)*.25,0,0,1);}`),
      grad: prog(`void main(){o=vec4(texture(V,u).xy-.5*vec2(texture(P,u+vec2(px.x,0)).x-texture(P,u-vec2(px.x,0)).x,texture(P,u+vec2(0,px.y)).x-texture(P,u-vec2(0,px.y)).x),0,1);}`),
      temp: prog(`
        void main(){
          vec4 s=texture(T,u-shift-texture(V,u).xy*dt*px);
          float hole=fbm(u*vec2(30,18)-vec2(0,time*4.));
          float t=max(s.r*exp(-dt*1.8)-dt*(.1+2.2*hole*hole),0.);
          float e=texture(E,u).r;
          t=max(t,e*(.15+1.05*smoothstep(.3,.72,fbm(u*vec2(55,40)-vec2(0,time*7.)))));
          float m=s.g*exp(-dt*.55)+dt*(smoothstep(.04,.2,t)*(1.-smoothstep(.2,.45,t))*1.1+e*.25);
          o=vec4(t,min(m,1.),0,1);}`),
      show: prog(`
        void main(){
          vec4 s=texture(T,u);
          float below=texture(T,u-vec2(0,.05)).r,gw=0.;
          for(int i=0;i<24;i++){float a=float(i)*2.6,r=.01+float(i)*.006;gw+=texture(T,u+vec2(cos(a),sin(a)*1.5)*r).r;}
          gw/=24.;
          vec2 wob=vec2(n(u*45.-vec2(0,time*5.))-.5,n(u*45.+9.-vec2(0,time*5.))-.5);
          vec3 c=texture(S,u+wob*below*.014).rgb;
          c*=1.+vec3(2.6,1.3,.5)*gw;
          float m=s.g*(.45+.9*fbm(u*vec2(22,15)-vec2(time*.15,time*.9)));
          c=mix(c,vec3(.085,.065,.06)+vec3(.5,.2,.06)*gw,clamp(m*.8,0.,.75));
          float t=s.r;
          vec3 f=mix(vec3(.55,.03,0),vec3(1.,.36,.01),smoothstep(.08,.35,t));
          f=mix(f,vec3(1.,.73,.13),smoothstep(.32,.62,t));
          f=mix(f,vec3(1.,.97,.78),smoothstep(.62,.95,t));
          float a=smoothstep(.02,.42,t);
          c=c*(1.-a*.55)+f*a*(.9+.35*smoothstep(.5,1.,t));
          c+=vec3(1.,.42,.08)*gw*.75;
          o=vec4(c,1);}`)
    };
    var passFn = pass;
    pairFns.pass = passFn;
  } catch (err) {
    console.warn('[inferno] fluid fire unavailable — host should use its fallback flames:', err && err.message || err);
    if (view) view.remove();
    return null;
  }
  const pass = pairFns.pass, { vel, temp, pres, div } = pairFns;
  divT = div;

  /* ---------- sampling ---------- */
  function samplesFor(mesh) {
    const geo = mesh.geometry, mat = mesh.material;
    if (!geo || !geo.attributes.position) return [];
    const pos = geo.attributes.position, uvA = geo.attributes.uv, ix = geo.index;
    let alpha = null, alphaMin = 60;
    const map = mat && mat.map;
    if (map && map.image && uvA) {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const q = c.getContext('2d', { willReadFrequently: true });
        q.drawImage(map.image, 0, 0, 128, 128);
        alpha = q.getImageData(0, 0, 128, 128).data;
        if (mat.alphaTest > 0) alphaMin = Math.max(10, mat.alphaTest * 255 * 0.9);
      } catch (_) { alpha = null; }
    }
    const tris = [];
    let total = 0;
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    const tri = new THREE.Triangle();
    const count = ix ? ix.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const ids = [0, 1, 2].map(k => ix ? ix.getX(i + k) : i + k);
      va.fromBufferAttribute(pos, ids[0]); vb.fromBufferAttribute(pos, ids[1]); vc.fromBufferAttribute(pos, ids[2]);
      tri.set(va, vb, vc);
      const area = tri.getArea();
      if (area <= 0) continue;
      total += area;
      tris.push({ ids, a: va.clone(), b: vb.clone(), c: vc.clone(), sum: total });
    }
    if (!total || !tris.length) return [];
    const out = [];
    for (let k = 0; k < O.sampleAttempts && out.length < O.samples; k++) {
      const x = Math.random() * total;
      let lo = 0, hi = tris.length - 1;           /* binary search on cumulative area */
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid].sum < x) lo = mid + 1; else hi = mid; }
      const t = tris[lo];
      let r = Math.random(), s = Math.random();
      if (r + s > 1) { r = 1 - r; s = 1 - s; }
      if (alpha) {
        const w = [1 - r - s, r, s];
        let U = 0, V = 0;
        t.ids.forEach((id, j) => { U += uvA.getX(id) * w[j]; V += uvA.getY(id) * w[j]; });
        const X = Math.min(127, Math.max(0, U * 128 | 0)), Y = Math.min(127, Math.max(0, (1 - V) * 128 | 0));
        if (alpha[(Y * 128 + X) * 4 + 3] < alphaMin) continue;
      }
      out.push(t.a.clone().addScaledVector(_v2.copy(t.b).sub(t.a), r).addScaledVector(_v2.copy(t.c).sub(t.a), s));
    }
    return out;
  }

  /* ---------- material patching (chains any existing onBeforeCompile) ---------- */
  function cloneWithHooks(mat) {
    const c = mat.clone();
    if (Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile')) c.onBeforeCompile = mat.onBeforeCompile;
    if (Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey')) c.customProgramCacheKey = mat.customProgramCacheKey;
    c.userData = { ...mat.userData };  /* keep shared uniform objects (e.g. paperize uBurn) by reference */
    return c;
  }
  function patchMaterial(mat, un) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, ...rest) => {
      if (prev) prev.call(mat, shader, ...rest);
      Object.assign(shader.uniforms, un);
      if (shader.vertexShader.includes('#include <project_vertex>'))
        shader.vertexShader = INFERNO_VERT_HEAD + shader.vertexShader.replace(
          '#include <project_vertex>', '#include <project_vertex>\nvB=(modelMatrix*vec4(transformed,1.)).xyz;');
      if (shader.fragmentShader.includes('#include <dithering_fragment>'))
        shader.fragmentShader = INFERNO_FRAG_HEAD + shader.fragmentShader.replace(
          '#include <dithering_fragment>', '#include <dithering_fragment>\n' + INFERNO_FRAG_TAIL);
    };
    const id = ++INFERNO_SEQ;
    mat.customProgramCacheKey = () => 'inferno#' + id;  /* unique: never share programs across burns */
    mat.userData.__inferno = true;
    mat.needsUpdate = true;
    return mat;
  }

  /* ---------- public API ---------- */
  function add(mesh, addOpts = {}) {
    if (!mesh || !mesh.geometry || !mesh.material || Array.isArray(mesh.material)) {
      console.warn('[inferno] add(): unsupported mesh/material, skipped');
      return null;
    }
    if (byMesh.has(mesh)) return byMesh.get(mesh);
    mesh.updateWorldMatrix(true, false);
    const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).length() || 1;
    const un = { bO: { value: new THREE.Vector3() }, bR: { value: 0 }, bS: { value: size * 0.22 } };
    let mat = mesh.material;
    if (addOpts.cloneMaterial !== false) { if (!mat.userData.__inferno) mat = cloneWithHooks(mat); }
    if (!mat.userData.__inferno) patchMaterial(mat, un);
    mesh.material = mat;
    const entry = { mesh, material: mat, un, size, pts: samplesFor(mesh), on: false, done: false, far: 0, r: 0 };
    list.push(entry); byMesh.set(mesh, entry);
    return entry;
  }

  function resolve(target) {
    if (!target) return null;
    if (byMesh.has(target)) return byMesh.get(target);
    return list.find(e => e === target) || null;
  }

  function ignite(target, point) {
    const e = resolve(target);
    if (!e || e.on || disposed) return false;
    e.mesh.updateWorldMatrix(true, false);
    if (point) e.un.bO.value.copy(point);
    else { new THREE.Box3().setFromObject(e.mesh).getCenter(e.un.bO.value); e.un.bO.value.y += e.size * 0.1; }
    let far = 0;
    for (const p of e.pts) {
      _v.copy(p).applyMatrix4(e.mesh.matrixWorld);
      far = Math.max(far, _v.distanceTo(e.un.bO.value));
    }
    e.far = Math.max(far, e.size * 0.25);
    e.r = 0; e.un.bR.value = 0;
    e.on = true; e.done = false;
    e.mesh.visible = true;
    idle = 0;
    return true;
  }

  function stateOf(target) {
    const e = resolve(target);
    if (!e) return null;
    const span = e.far + e.un.bS.value * 1.6;
    return { on: e.on, done: e.done, burning: e.on && !e.done, progress: span > 0 ? Math.min(1, e.r / span) : 0 };
  }

  function clearSim() {
    for (const t of [temp.a, temp.b, vel.a, vel.b, pres.a, pres.b, divT])
      for (const tt of [t.t]) { gl.bindTexture(gl.TEXTURE_2D, tt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, O.simW, O.simH, 0, gl.RGBA, gl.HALF_FLOAT, null); }
    flakes = []; sparks = []; anchor = null; idle = 1e9;
    view.style.display = 'none';
  }

  function reset(target) {
    const resetOne = e => {
      e.on = false; e.done = false; e.r = 0; e.un.bR.value = 0;
      e.mesh.visible = true;
    };
    if (target === undefined) { list.forEach(resetOne); clearSim(); }
    else { const e = resolve(target); if (e) resetOne(e); }
  }

  function onPointerDown(e) {
    if (!cam || disposed) return;
    const r = game.getBoundingClientRect();
    if (!r.width || !r.height) return;
    ray.setFromCamera(new THREE.Vector2(
      (e.clientX - r.left) / r.width * 2 - 1,
      1 - (e.clientY - r.top) / r.height * 2), cam);
    const meshes = list.filter(x => !x.done).map(x => x.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) ignite(hit.object, hit.point);
  }
  if (O.clickToIgnite) game.addEventListener('pointerdown', onPointerDown);

  function setActive(v) {
    active = !!v;
    if (!active && view) view.style.display = 'none';
  }

  function update(camera, dtOverride) {
    if (disposed || !active || !gl) return;
    cam = camera;
    const now = performance.now();
    const dt = dtOverride !== undefined ? dtOverride : Math.min(0.033, Math.max(0.0001, (now - last) / 1000));
    last = now; time += dt;

    const RND = Math.random;
    eg.fillStyle = '#000'; eg.fillRect(0, 0, sc.width, sc.height);
    const emitG2 = emitC.getContext('2d');
    emitG2.fillStyle = '#000'; emitG2.fillRect(0, 0, O.simW, O.simH);

    /* advance burn fronts, collect emission + lit points */
    let burning = 0;
    _mid.set(0, 0, 0);
    const lit = [];
    const pSpark = 1 - Math.exp(-0.5 * dt), pFlake = 1 - Math.exp(-0.36 * dt);
    for (const e of list) {
      if (!e.on || e.done) continue;
      e.r += dt * e.size / O.spreadSeconds;
      e.un.bR.value = e.r;
      if (e.r > e.far + e.un.bS.value * 1.6) { e.done = true; e.mesh.visible = false; continue; }
      e.mesh.updateWorldMatrix(true, false);
      const s = e.un.bS.value, origin = e.un.bO.value, mw = e.mesh.matrixWorld;
      for (const p of e.pts) {
        _v.copy(p).applyMatrix4(mw);
        const d = (e.r - _v.distanceTo(origin)) / s;
        if (d < 0 || d > 0.7) continue;
        burning++; _mid.add(_v);
        if (lit.length < 200) lit.push(_v.clone());
        _v2.copy(_v).project(camera);
        if (_v2.z > 1) continue;
        const x = (_v2.x + 1) / 2, y = (1 - _v2.y) / 2;
        emitG2.fillStyle = `rgb(${235 * Math.min(1, (0.7 - d) / 0.3) | 0},0,0)`;
        emitG2.fillRect(x * O.simW - 1.5, y * O.simH - 2, 3, 3);
        if (RND() < pSpark && sparks.length < O.maxSparks)
          sparks.push({ x: x * sc.width, y: y * sc.height, vx: (RND() - .5) * 120, vy: -90 - RND() * 210, life: .4 + RND() * 1.2 });
        if (RND() < pFlake && flakes.length < O.maxFlakes)
          flakes.push({ x: x * sc.width, y: y * sc.height, vx: (RND() - .5) * 80, vy: -110 + RND() * 110, a: RND() * 6, va: (RND() - .5) * 10, s: 2 + RND() * 4, life: 2 + RND() * 3 });
      }
    }

    /* chain-spread, throttled */
    chainTimer += dt;
    if (O.chainSpread && chainTimer > 0.25 && lit.length) {
      chainTimer = 0;
      for (const e of list) {
        if (e.on || e.done) continue;
        _box.setFromObject(e.mesh);
        const near = lit.find(p => _box.distanceToPoint(p) < e.size * 0.05);
        if (near) ignite(e, near);
      }
    }

    idle = burning ? 0 : idle + dt;
    if (idle > O.idleHideSeconds) { view.style.display = 'none'; anchor = null; return; }

    /* camera-motion compensation for the fluid field */
    let shift = [0, 0];
    if (anchor) {
      _v.copy(anchor).project(camera);
      if (_v.z < 1) shift = [(_v.x - prevA.x) / 2, (_v.y - prevA.y) / 2];
    }
    if (burning) anchor = _mid.clone().divideScalar(burning);
    if (anchor) {
      _v.copy(anchor).project(camera);
      if (_v.z < 1) prevA.set(_v.x, _v.y);
    }

    /* size the scene-copy + overlay to the host drawing buffer */
    if (sc.width !== game.width || sc.height !== game.height) {
      sc.width = view.width = Math.max(2, game.width);
      sc.height = view.height = Math.max(2, game.height);
    }
    const r = game.getBoundingClientRect();
    Object.assign(view.style, {
      display: 'block', left: r.left + 'px', top: r.top + 'px',
      width: r.width + 'px', height: r.height + 'px'
    });

    /* flakes + sparks into the scene copy */
    eg.drawImage(game, 0, 0);
    for (const f of flakes) {
      f.life -= dt; f.a += f.va * dt;
      f.vy = Math.min(f.vy + 130 * dt, 35 + f.s * 6);
      f.vx += Math.sin(time * 4 + f.a) * 60 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.life <= 0) continue;
      eg.save(); eg.translate(f.x, f.y); eg.rotate(f.a); eg.scale(1, .25 + Math.abs(Math.sin(f.a * 1.7)) * .75);
      eg.globalAlpha = Math.max(0, Math.min(1, f.life)); eg.fillStyle = '#3a322e';
      eg.beginPath(); eg.moveTo(-f.s, -f.s * .3); eg.lineTo(f.s * .2, -f.s * .8); eg.lineTo(f.s, f.s * .2); eg.lineTo(-f.s * .3, f.s * .7); eg.fill(); eg.restore();
    }
    eg.globalCompositeOperation = 'lighter'; eg.lineWidth = 1.5;
    for (const p of sparks) {
      p.life -= dt; p.vx += (RND() - .5) * 1000 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) continue;
      eg.strokeStyle = `rgba(255,190,80,${Math.max(0, Math.min(1, p.life))})`;
      eg.beginPath(); eg.moveTo(p.x, p.y); eg.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); eg.stroke();
    }
    eg.globalCompositeOperation = 'source-over';
    flakes = flakes.filter(f => f.life > 0);
    sparks = sparks.filter(p => p.life > 0);

    /* upload + simulate */
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const [t, c] of [[emitT, emitC], [sceneT, sc]]) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    pass(progFns.vel, vel.b, { V: vel.a.t, T: temp.a.t, dt, time, shift }); vel.swap();
    pass(progFns.div, divT, { V: vel.a.t });
    for (let i = 0; i < O.iterations; i++) { pass(progFns.jac, pres.b, { P: pres.a.t, D: divT.t }); pres.swap(); }
    pass(progFns.grad, vel.b, { V: vel.a.t, P: pres.a.t }); vel.swap();
    pass(progFns.temp, temp.b, { T: temp.a.t, V: vel.a.t, E: emitT, dt, time, shift }); temp.swap();
    pass(progFns.show, null, { T: temp.a.t, S: sceneT, time });
  }

  function dispose() {
    disposed = true;
    if (O.clickToIgnite) game.removeEventListener('pointerdown', onPointerDown);
    for (const p of programs) gl.deleteProgram(p);
    for (const t of glTextures) gl.deleteTexture(t);
    view.remove();
    list.length = 0; byMesh.clear();
  }

  return {
    add, ignite, reset, resetAll: () => reset(), update, setActive, dispose,
    isBurning: t => { const s = stateOf(t); return !!(s && s.burning); },
    isDone: t => { const s = stateOf(t); return !!(s && s.done); },
    stateOf,
    entries: () => list.slice()
  };
}
