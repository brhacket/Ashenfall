import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Custom screen-space ambient occlusion (three r188 removed SSAOPass upstream).
// Renders packed depth + view-space normals into targets with override materials,
// then composites a 24-tap hemisphere-kernel SSAO over the scene color.
// Objects in fxList (transparent FX: flames, fog sheets, particles...) are hidden
// during the prepasses so they don't stamp themselves into the depth buffer.
export class SSAOPassCustom extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.fxList = [];
    this.kernelRadius = 0.85;
    this.strength = 1.15;
    this.bias = 0.04;
    this.needsSwap = true;

    const w = Math.max(2, Math.floor(innerWidth * 0.8));
    const h = Math.max(2, Math.floor(innerHeight * 0.8));
    this.depthTarget = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.normalTarget = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.normalMaterial = new THREE.MeshNormalMaterial();

    const kernel = [];
    for (let i = 0; i < 24; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random());
      v.normalize();
      const s = 0.15 + 0.85 * Math.pow(i / 24, 2);
      v.multiplyScalar(s);
      kernel.push(v);
    }
    const noiseSize = 256;
    const noiseData = new Uint8Array(noiseSize * noiseSize * 4);
    for (let i = 0; i < noiseSize * noiseSize; i++) {
      noiseData[i * 4] = (Math.random() * 2 - 1) * 0.5 * 255 + 127.5;
      noiseData[i * 4 + 1] = (Math.random() * 2 - 1) * 0.5 * 255 + 127.5;
      noiseData[i * 4 + 2] = Math.random() * 255;
      noiseData[i * 4 + 3] = 255;
    }
    const noiseTex = new THREE.DataTexture(noiseData, noiseSize, noiseSize);
    noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
    noiseTex.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: this.depthTarget.texture },
        tNormal: { value: this.normalTarget.texture },
        tNoise: { value: noiseTex },
        uProj: { value: camera.projectionMatrix },
        uProjInv: { value: camera.projectionMatrixInverse },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uRadius: { value: this.kernelRadius },
        uStrength: { value: this.strength },
        uBias: { value: this.bias },
        uKernel: { value: kernel },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tNormal;
        uniform sampler2D tNoise;
        uniform mat4 uProj, uProjInv;
        uniform float uCameraNear, uCameraFar, uRadius, uStrength, uBias;
        uniform vec3 uKernel[24];
        varying vec2 vUv;
        float readDepth(vec2 uv) { return unpackRGBAToDepth(texture2D(tDepth, uv)); }
        vec3 viewPosFromUV(vec2 uv, float depth) {
          vec4 clip = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          return clip.xyz / clip.w;
        }
        void main() {
          vec3 sceneCol = texture2D(tDiffuse, vUv).rgb;
          float depth = readDepth(vUv);
          vec3 viewPos = viewPosFromUV(vUv, depth);
          float dist = -viewPos.z;
          if (dist > uCameraFar * 0.98 || dist <= 0.0) {
            gl_FragColor = vec4(sceneCol, 1.0);
            return;
          }
          vec3 normal = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
          if (dot(normal, normal) < 0.001) {
            gl_FragColor = vec4(sceneCol, 1.0);
            return;
          }
          normal = normalize(normal);
          vec3 noiseVec = texture2D(tNoise, gl_FragCoord.xy / 256.0).rgb * 2.0 - 1.0;
          vec3 tangent = normalize(noiseVec - normal * dot(noiseVec, normal) + vec3(1e-5));
          vec3 bitangent = cross(normal, tangent);
          mat3 TBN = mat3(tangent, bitangent, normal);
          float occlusion = 0.0;
          for (int i = 0; i < 24; i++) {
            vec3 samplePos = viewPos + (TBN * uKernel[i]) * uRadius;
            vec4 clip = uProj * vec4(samplePos, 1.0);
            if (clip.w <= 0.0) continue;
            vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
            if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
            float sd = readDepth(suv);
            float sampleViewZ = perspectiveDepthToViewZ(sd, uCameraNear, uCameraFar);
            float rangeCheck = smoothstep(0.0, 1.0, uRadius / max(0.001, abs(viewPos.z - sampleViewZ)));
            float occ = (sampleViewZ >= samplePos.z + uBias) ? 1.0 : 0.0;
            occlusion += occ * rangeCheck;
          }
          occlusion /= 24.0;
          float ao = 1.0 - uStrength * occlusion;
          float distFade = 1.0 - smoothstep(16.0, 52.0, dist);
          ao = mix(1.0, ao, distFade);
          gl_FragColor = vec4(sceneCol * ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this._clearColor = new THREE.Color();
  }

  render(renderer, writeBuffer, readBuffer) {
    const scene = this.scene;
    const hidden = [];
    for (const o of this.fxList) {
      if (o && o.visible) { o.visible = false; hidden.push(o); }
    }
    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._clearColor);
    scene.background = null;
    renderer.setClearColor(0xffffff, 1);

    scene.overrideMaterial = this.depthMaterial;
    renderer.setRenderTarget(this.depthTarget);
    renderer.render(scene, this.camera);
    scene.overrideMaterial = this.normalMaterial;
    renderer.setRenderTarget(this.normalTarget);
    renderer.render(scene, this.camera);

    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    renderer.setClearColor(this._clearColor, prevClearAlpha);
    for (const o of hidden) o.visible = true;

    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.uProj.value = this.camera.projectionMatrix;
    this.material.uniforms.uProjInv.value = this.camera.projectionMatrixInverse;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.fsQuad.render(renderer);
  }

  setSize(width, height) {
    this.depthTarget.setSize(width, height);
    this.normalTarget.setSize(width, height);
  }

  dispose() {
    this.depthTarget.dispose();
    this.normalTarget.dispose();
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
