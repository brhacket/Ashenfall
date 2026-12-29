// ============================================================================
//  SCENE TRANSITION — reusable "world changes only behind the camera" system.
//
//  Two complete scenes (A and B) are composed over the same space. Scene B
//  starts hidden. When trigger() is called (e.g. interacting with an NPC),
//  every registered object flips from A to B **whole**, but ONLY once it is
//  provably rendering ZERO pixels — we track what actually left the rendered
//  image, never the camera position. What you see never changes.
//
//  TWO-PHASE RULE (designed so the trigger frame costs ~nothing):
//    1. FRUSTUM SWEEP (every frame, CPU only): an item whose bounding sphere
//       lies completely outside the camera frustum rendered zero pixels by
//       definition, so it flips instantly — thousands of sphere tests cost
//       microseconds, no GPU readback, no stall. This handles everything
//       behind/around the camera.
//    2. PIXEL SWEEP (amortized, for items still in-frame but OCCLUDED behind
//       houses/trees): ONE low-res ID render + readback per slice, at most
//       every other frame, alternating sides and depth-peels one frame at a
//       time. The work the old design did in a single 6-render burst (the
//       trigger-frame lag spike) is now spread over many frames — invisible,
//       because occluded items cannot be seen flipping anyway.
//  Items should be FINE-GRAINED (small spatial chunks): the frustum test is
//  exact for small spheres, so phase 1 resolves almost everything and the
//  world transforms in fine pieces that creep around the frame edges.
//
//  Usage (any chapter, any pair of scenes):
//    import { createSceneTransition } from './transition.js';
//    const t = createSceneTransition({ groupA, groupB, tracking: 'pixels' });
//    t.register(obj, { side: 'A'|'B', x, z, radius, centerY, sphere });
//    t.trigger();                                  // arm the mask lift
//    const p = t.update(camera, renderer, scene);  // 0..1 turn progress
//    t.progress; t.flippedCount; t.triggered;
//    t.onFlip = (item) => { ... };                 // optional
//    t.reset();                                    // restore Scene A whole
//    t.warmup(camera, renderer, scene);            // pre-compile ID shader
//
//  NOTE: anything added to a registered subtree AFTER register() must be
//  re-marked (obj.traverse(o => o.userData._transitionItemOwner = item)).
// ============================================================================
import * as THREE from 'three';

export function createSceneTransition(opts = {}) {
  const items = [];
  let groupA = opts.groupA || null;
  let groupB = opts.groupB || null;
  let triggered = false;
  let flippedCount = 0;
  let progress = 0;
  let prevYaw = null;
  let cumYaw = 0, cumMin = 0, cumMax = 0;
  const MAX_PEELS = 4;
  const PIXEL_EVERY_N_FRAMES = 4; // at most one ID render per N frames (readback stalls if too frequent)

  const _fwd = new THREE.Vector3();
  const _mat = new THREE.Matrix4();
  const _frustum = new THREE.Frustum();
  let _frame = 0;

  function register(obj, ropts = {}) {
    const side = ropts.side || 'A';
    const isForest = side === 'B';
    const x = ropts.x !== undefined ? ropts.x : obj.position.x;
    const z = ropts.z !== undefined ? ropts.z : obj.position.z;
    const item = {
      obj,
      side,
      isForest,
      x, z,
      flipped: false,
      sphere: null,
      _index: items.length
    };
    if (ropts.sphere) {
      item.sphere = ropts.sphere.clone();
    } else if (ropts.radius !== undefined) {
      const r = ropts.radius;
      item.sphere = new THREE.Sphere(
        new THREE.Vector3(x, ropts.centerY !== undefined ? ropts.centerY : r * 0.7, z),
        r * 1.35
      );
    } else {
      obj.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(obj);
      item.sphere = box.isEmpty()
        ? new THREE.Sphere(new THREE.Vector3(x, 1, z), 2)
        : box.getBoundingSphere(new THREE.Sphere());
    }
    items.push(item);
    _passCacheDirty = true; // owned-object list changed; rebuild on next pixel slice
    obj.userData.transitionItem = item;
    obj.traverse((o) => { o.userData._transitionItemOwner = item; });
    return item;
  }

  function applyStatic(item) {
    // Visibility is governed purely by the flip state (no popup folding):
    // A items show until flipped, B items show once flipped.
    item.obj.visible = item.isForest ? item.flipped : !item.flipped;
  }

  function flipItem(item) {
    if (item.flipped) return;
    item.flipped = true;
    flippedCount++;
    applyStatic(item);
    if (typeof api.onFlip === 'function') api.onFlip(item);
  }

  function trigger() {
    if (triggered) return false;
    triggered = true;
    prevYaw = null;
    cumYaw = 0; cumMin = 0; cumMax = 0;
    progress = 0;
    _pxState.active = false;
    _pxState.found = new Set();
    if (groupB) groupB.visible = true; // unmasked — pieces still hide until flipped
    for (const item of items) applyStatic(item);
    if (typeof api.onTrigger === 'function') api.onTrigger();
    return true;
  }

  // ---- Phase 1: frustum sweep (zero GPU cost) ----
  function frustumSweep(camera) {
    camera.updateMatrixWorld();
    _mat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_mat);
    for (const item of items) {
      if (item.flipped) continue;
      if (!_frustum.intersectsSphere(item.sphere)) flipItem(item);
    }
  }

  // ---- Phase 2: amortized pixel sweep for occluded items ----
  // One peel render per slice. Rendered-id sets accumulate per side until a
  // peel finds nothing new (every layer counted) — then the side's remaining
  // unflipped items are provably occluded/off-screen and flip.
  let _rt = null;
  let _px = null;
  function idMaterialFor(item) {
    if (!item._idMat) {
      const id = item._index + 1;
      item._idMat = new THREE.ShaderMaterial({
        uniforms: { uId: { value: new THREE.Vector2((id % 256) / 255, Math.floor(id / 256) / 255) } },
        vertexShader: `
          void main(){
            vec4 p = vec4(position, 1.0);
            #ifdef USE_INSTANCING
              p = instanceMatrix * p;
            #endif
            gl_Position = projectionMatrix * modelViewMatrix * p;
          }
        `,
        fragmentShader: `
          uniform vec2 uId;
          void main(){ gl_FragColor = vec4(uId, 0.0, 1.0); }
        `,
        side: THREE.DoubleSide
      });
    }
    return item._idMat;
  }

  let _passCache = null;
  let _passCacheDirty = true;
  function collectPassObjects(scene) {
    if (_passCache && !_passCacheDirty) return _passCache;
    _passCacheDirty = false;
    const owned = [];
    const unowned = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLineSegments || o.isSprite || o.isPoints)) return;
      const owner = o.userData._transitionItemOwner;
      if (owner && (o.isMesh || o.isLineSegments)) {
        const m = o.material;
        const m0 = Array.isArray(m) ? m[0] : m;
        owned.push({
          o, mat: m,
          idMat: idMaterialFor(owner),
          depthWrite: !(m0 && m0.transparent && (m0.opacity === undefined || m0.opacity < 0.99))
        });
      } else {
        unowned.push(o);
      }
    });
    _passCache = { owned, unowned };
    return _passCache;
  }

  // Render one ID frame with items visible per `visFn(item)`; returns the
  // set of item indices that rasterized >= 1 pixel. Restores all state.
  function renderIdFrame(camera, renderer, scene, passes, visFn) {
    const h = opts.pixelHeight || 72;
    const w = Math.max(80, Math.min(256, Math.round(h * camera.aspect)));
    if (!_rt) _rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
    else if (_rt.width !== w || _rt.height !== h) _rt.setSize(w, h);

    const rootVis = items.map((item) => [item.obj, item.obj.visible]);
    const unownedVis = passes.unowned.map((o) => [o, o.visible]);
    for (const item of items) item.obj.visible = visFn(item);
    for (const u of passes.unowned) u.visible = false;
    for (const e of passes.owned) {
      e.o.material = e.idMat;
      e.idMat.depthWrite = e.depthWrite;
    }

    const prevBg = scene.background;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(_rt);
    renderer.render(scene, camera);
    const need = w * h * 4;
    if (!_px || _px.length < need) _px = new Uint8Array(need);
    renderer.readRenderTargetPixels(_rt, 0, 0, w, h, _px);
    renderer.setRenderTarget(null);
    scene.background = prevBg;
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    for (const e of passes.owned) e.o.material = e.mat;
    for (const [o, v] of unownedVis) o.visible = v;
    for (const [root, v] of rootVis) root.visible = v;

    const visible = new Set();
    for (let i = 0; i < need; i += 4) {
      const id = _px[i] + _px[i + 1] * 256;
      if (id >= 1 && id <= items.length) visible.add(id - 1);
    }
    return visible;
  }

  const _pxState = {
    active: false,
    isForestSide: false,
    peel: 0,
    found: new Set(),
    startPos: new THREE.Vector3(),
    lastSliceFrame: -999,
    lastCamPos: new THREE.Vector3(),
    lastYaw: 0,
    hasCamStamp: false
  };

  function pixelSlice(camera, renderer, scene) {
    const st = _pxState;
    if (_frame - st.lastSliceFrame < PIXEL_EVERY_N_FRAMES) return;
    // Movement gate: don't re-render the ID pass for a static camera (the
    // occluded set cannot change). A slow fallback timer still sweeps
    // eventually, so items occluded while standing still flip invisibly.
    camera.getWorldDirection(_fwd);
    const yawNow = Math.atan2(_fwd.z, _fwd.x);
    let dyaw = Math.abs(yawNow - st.lastYaw);
    while (dyaw > Math.PI) dyaw = Math.abs(dyaw - Math.PI * 2);
    const moved = !st.hasCamStamp || camera.position.distanceTo(st.lastCamPos) > 0.6 || dyaw > 0.035;
    if (!moved && _frame - st.lastSliceFrame < 20) return; // settled world finishes in ~0.3s, not seconds
    st.lastSliceFrame = _frame;
    st.lastCamPos.copy(camera.position);
    st.lastYaw = yawNow;
    st.hasCamStamp = true;

    // If the camera travelled far since this side-pass began, restart it
    // against the fresh view (found-set would be stale).
    if (st.active && camera.position.distanceTo(st.startPos) > 9) {
      st.active = false; st.peel = 0; st.found.clear();
    }

    // Advance to a side that still has unflipped items.
    for (let tries = 0; tries < 2; tries++) {
      const anyLeft = items.some((it) => it.isForest === st.isForestSide && !it.flipped);
      if (anyLeft) break;
      st.isForestSide = !st.isForestSide;
      st.active = false; st.peel = 0; st.found.clear();
    }
    if (!items.some((it) => it.isForest === st.isForestSide && !it.flipped)) return;

    if (!st.active) {
      st.active = true;
      st.peel = 0;
      st.found.clear();
      st.startPos.copy(camera.position);
    }

    const side = st.isForestSide;
    const passes = collectPassObjects(scene);
    const found = st.found;
    const visible = renderIdFrame(camera, renderer, scene, passes,
      (item) => item.isForest === side && !item.flipped && !found.has(item._index));

    let fresh = 0;
    for (const idx of visible) {
      const it = items[idx];
      if (it && it.isForest === side && !it.flipped && !found.has(idx)) {
        found.add(idx);
        fresh++;
      }
    }

    const remaining = items.filter((it) => it.isForest === side && !it.flipped);
    if (fresh === 0 || st.peel + 1 >= MAX_PEELS || found.size >= remaining.length) {
      // Every depth layer counted: the rest of this side is off-screen/occluded.
      for (const item of remaining) {
        if (!found.has(item._index)) flipItem(item);
      }
      st.active = false;
      st.peel = 0;
      st.found.clear();
      st.isForestSide = !side;
    } else {
      st.peel++;
    }
  }

  // Pre-compile the ID shader + RT during load (cover screen), so the first
  // pixel slice after trigger() never pays a compile hitch.
  function warmup(camera, renderer, scene) {
    if (!renderer || !scene || !camera) return;
    try {
      const passes = collectPassObjects(scene);
      renderIdFrame(camera, renderer, scene, passes, (item) => !item.isForest);
    } catch (e) { /* warmup is best-effort */ }
  }

  function update(camera, renderer = null, scene = null) {
    _frame++;
    if (!triggered) return progress;

    // Track cumulative turn (for atmosphere/grading progress)
    camera.getWorldDirection(_fwd);
    _fwd.y = 0;
    if (_fwd.lengthSq() > 0.001) {
      _fwd.normalize();
      const yaw = Math.atan2(_fwd.z, _fwd.x);
      if (prevYaw === null) prevYaw = yaw;
      let dy = yaw - prevYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      prevYaw = yaw;
      cumYaw += dy;
      cumMin = Math.min(cumMin, cumYaw);
      cumMax = Math.max(cumMax, cumYaw);
      progress = Math.max(0, Math.min(1, (cumMax - cumMin) / Math.PI));
    }

    // Phase 1 — everything off-screen flips now, for free.
    frustumSweep(camera);
    if (flippedCount >= items.length) return progress;

    // Phase 2 — occluded leftovers, one peel per slice, spread over frames.
    if (opts.tracking === 'pixels' && renderer && scene) {
      pixelSlice(camera, renderer, scene);
    }
    return progress;
  }

  // Completion guarantee: flip EVERY remaining item now, so the new scene
  // is spawned whole and no old-scene pieces linger anywhere afterwards.
  function forceComplete() {
    if (!triggered) return false;
    let any = false;
    for (const item of items) {
      if (!item.flipped) { flipItem(item); any = true; }
    }
    progress = 1;
    _pxState.active = false;
    _pxState.peel = 0;
    _pxState.found.clear();
    return any;
  }

  function reset() {
    triggered = false;
    flippedCount = 0;
    progress = 0;
    prevYaw = null;
    cumYaw = 0; cumMin = 0; cumMax = 0;
    _pxState.active = false;
    _pxState.peel = 0;
    _pxState.found.clear();
    for (const item of items) {
      item.flipped = false;
      applyStatic(item);
    }
    if (groupB) groupB.visible = false;
  }

  const api = {
    register,
    trigger,
    arm: trigger,
    update,
    forceComplete,
    reset,
    warmup,
    setGroups(a, b) { groupA = a; groupB = b; },
    invalidateCache() { _passCacheDirty = true; },
    items,
    onFlip: null,
    onTrigger: null,
    get triggered() { return triggered; },
    get progress() { return progress; },
    get flippedCount() { return flippedCount; },
    get flipFraction() { return items.length ? flippedCount / items.length : 0; }
  };
  return api;
}
