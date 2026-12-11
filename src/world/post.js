// Post pipeline: the scene renders into a linear HDR target; then (High) ambient occlusion from that
// target's depth and a soft bloom of the brightest highlights; then one grading pass to the screen:
// exposure, AO, bloom, ACES, a gentle S-curve, saturation, warm highlights / tinted shadows, vignette,
// dithering and sRGB. Low keeps the same grade (same look) without AO and bloom, plus FXAA.
//
// Because materials render into a target, three applies no tone mapping or sRGB encoding in them:
// exposure lives in `grade.uniforms.uExposure`, and fog/water mix in linear HDR (fog colour is linear).
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { QUALITY } from './quality.js';

const quadVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Bright pass: soft-knee threshold on exposed luminance; clamps the sun disc and glints first.
const brightFrag = /* glsl */ `
uniform sampler2D tSrc;
uniform float uExposure, uThreshold, uKnee;
varying vec2 vUv;
void main() {
  vec3 c = min(texture2D(tSrc, vUv).rgb, vec3(60.0)) * uExposure;
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float w = max(soft, l - uThreshold) / max(l, 1e-4);
  gl_FragColor = vec4(min(c * w, vec3(8.0)), 1.0);
}`;

// Dual-filter (Kawase) down / up sampling.
const downFrag = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const upFrag = /* glsl */ `
uniform sampler2D tSrc, tAdd;
uniform vec2 uTexel;
uniform float uAddW;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 + texture2D(tAdd, vUv).rgb * uAddW, 1.0);
}`;

const gradeFrag = /* glsl */ `
#include <packing>
uniform sampler2D tScene, tAO, tBloom, tDepth;
uniform float uNear, uFar;
uniform float uExposure, uAO, uBloom, uSat, uContrast, uVignette, uTime, uPivot, uDebug, uGrain;
uniform vec3 uBalance, uHighTint, uShadowTint;
uniform vec2 uRes;
varying vec2 vUv;

vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 color) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = inM * (color / 0.6);
  color = RRTAndODTFit(color);
  return clamp(outM * color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  #ifdef USE_AO
  float ao = texture2D(tAO, vUv).r;
  // AO only near the viewer: far away (karsts, the horizon) depth precision turns it into speckle
  float viewZ = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).r, uNear, uFar);
  ao = mix(ao, 1.0, smoothstep(35.0, 90.0, viewZ));
  c *= mix(1.0, ao, uAO);
  if (uDebug > 0.5) { gl_FragColor = vec4(vec3(ao), 1.0); return; }
  #endif
  c *= uExposure;
  #ifdef USE_BLOOM
  c += texture2D(tBloom, vUv).rgb * uBloom;
  #endif
  c *= uBalance;
  vec3 d = aces(c);
  // display-referred grading
  float l = dot(d, vec3(0.2126, 0.7152, 0.0722));
  // gentle S-curve around the pivot (keeps black and white fixed)
  vec3 s = d - uPivot;
  d = clamp(uPivot + s * (1.0 + uContrast) - uContrast * s * abs(s) / max(1.0 - uPivot, uPivot) , 0.0, 1.0);
  l = dot(d, vec3(0.2126, 0.7152, 0.0722));
  d = max(mix(vec3(l), d, uSat), 0.0);
  // split toning: warm highlights, tinted shadows (luminance-preserving-ish)
  float hi = smoothstep(0.35, 0.95, l), lo = 1.0 - smoothstep(0.05, 0.5, l);
  d *= mix(vec3(1.0), uHighTint, hi) * mix(vec3(1.0), uShadowTint, lo);
  // vignette
  vec2 q = vUv - 0.5;
  q.x *= uRes.x / uRes.y;
  d *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(q));
  d = toSRGB(clamp(d, 0.0, 1.0));
  d += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  // soft film grain (strongest in the mid-tones, animated)
  float gl = dot(d, vec3(0.299, 0.587, 0.114));
  float gn = hash12(floor(gl_FragCoord.xy / 1.5) + fract(uTime * 7.31) * vec2(113.0, 71.0)) - 0.5;
  d += gn * uGrain * (0.45 + 2.2 * gl * (1.0 - gl));
  gl_FragColor = vec4(d, 1.0);
}`;

export function createPost(renderer, scene, camera) {
  const quad = new FullScreenQuad(null);
  const mk = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({
    uniforms, defines, vertexShader: quadVert, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const grade = mk(gradeFrag, {
    tScene: { value: null }, tAO: { value: null }, tBloom: { value: null }, tDepth: { value: null }, uNear: { value: camera.near }, uFar: { value: camera.far },
    uExposure: { value: 1 }, uAO: { value: 1 }, uBloom: { value: 0.07 }, // sum of six blur levels: keep it subtle
    uSat: { value: 1 }, uContrast: { value: 0 }, uPivot: { value: 0.42 }, uVignette: { value: 0 }, uTime: { value: 0 }, uDebug: { value: 0 }, uGrain: { value: 0.035 },
    uBalance: { value: new THREE.Vector3(1, 1, 1) },
    uHighTint: { value: new THREE.Vector3(1, 1, 1) },
    uShadowTint: { value: new THREE.Vector3(1, 1, 1) },
    uRes: { value: new THREE.Vector2(1, 1) },
  });
  const bright = mk(brightFrag, { tSrc: { value: null }, uExposure: { value: 1 }, uThreshold: { value: 1.05 }, uKnee: { value: 0.65 } });
  const down = mk(downFrag, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const up = mk(upFrag, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uAddW: { value: 1 } });
  const fxaa = mk(FXAAShader.fragmentShader, THREE.UniformsUtils.clone(FXAAShader.uniforms));

  let sceneRT = null, ldrRT = null, gtao = null;
  let downs = [], ups = [];
  const size = new THREE.Vector2();
  const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false };

  function disposeAll() {
    sceneRT?.dispose(); ldrRT?.dispose();
    downs.forEach((r) => r.dispose()); ups.forEach((r) => r.dispose());
    downs = []; ups = []; sceneRT = ldrRT = null;
    if (gtao) { gtao.dispose(); gtao = null; }
  }

  function build() {
    disposeAll();
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.type = THREE.UnsignedIntType;
    sceneRT = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: QUALITY.msaa,
      depthTexture,
    });
    sceneRT.texture.name = 'sceneHDR';
    if (QUALITY.ao) {
      const aw = Math.round(w * QUALITY.aoScale), ah = Math.round(h * QUALITY.aoScale);
      gtao = new GTAOPass(scene, camera, aw, ah);
      // Use the main pass's depth (respects alpha-tested leaves, skips the transparent water) instead of
      // GTAOPass's own normal-override render; normals are reconstructed from depth.
      gtao.setGBuffer(depthTexture, undefined);
      gtao.output = GTAOPass.OUTPUT.Off;
      gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
      // (12 AO samples + an 8-tap denoise: ~2.5 ms less than 16 + 16 at 2880×1800, same look after the blur)
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
      gtao.gtaoMaterial.needsUpdate = true;
      gtao.pdMaterial.needsUpdate = true;
    }
    if (QUALITY.bloom) {
      let bw = Math.max(1, Math.round(w / 2)), bh = Math.max(1, Math.round(h / 2));
      for (let i = 0; i < 6; i++) {
        downs.push(new THREE.WebGLRenderTarget(bw, bh, rtOpts));
        if (i < 5) ups.push(new THREE.WebGLRenderTarget(bw, bh, rtOpts));
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
      }
    }
    if (QUALITY.fxaa) ldrRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    grade.defines = {};
    if (gtao) grade.defines.USE_AO = '';
    if (QUALITY.bloom) grade.defines.USE_BLOOM = '';
    grade.needsUpdate = true;
    grade.uniforms.uRes.value.set(w, h);
    fxaa.uniforms.resolution.value.set(1 / w, 1 / h);
  }

  function draw(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  function bloomPass(exposure) {
    bright.uniforms.tSrc.value = sceneRT.texture;
    bright.uniforms.uExposure.value = exposure;
    draw(bright, downs[0]);
    for (let i = 1; i < downs.length; i++) {
      down.uniforms.tSrc.value = downs[i - 1].texture;
      down.uniforms.uTexel.value.set(1 / downs[i - 1].width, 1 / downs[i - 1].height);
      draw(down, downs[i]);
    }
    let src = downs[downs.length - 1];
    for (let i = ups.length - 1; i >= 0; i--) {
      up.uniforms.tSrc.value = src.texture;
      up.uniforms.tAdd.value = downs[i].texture;
      up.uniforms.uAddW.value = 1.0;
      up.uniforms.uTexel.value.set(0.5 / src.width, 0.5 / src.height);
      draw(up, ups[i]);
      src = ups[i];
    }
    return ups[0].texture;
  }

  return {
    grade,
    bright,
    get sceneRT() { return sceneRT; },
    get gtao() { return gtao; },
    build,
    setSize() { build(); },
    render(time) {
      const exposure = renderer.toneMappingExposure;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      if (gtao) {
        gtao.render(renderer, null, sceneRT);
        grade.uniforms.tAO.value = gtao.pdRenderTarget.texture;
        grade.uniforms.tDepth.value = sceneRT.depthTexture;
      }
      if (QUALITY.bloom) grade.uniforms.tBloom.value = bloomPass(exposure);
      grade.uniforms.tScene.value = sceneRT.texture;
      grade.uniforms.uExposure.value = exposure;
      grade.uniforms.uTime.value = time;
      if (ldrRT) {
        draw(grade, ldrRT);
        fxaa.uniforms.tDiffuse.value = ldrRT.texture;
        draw(fxaa, null);
      } else {
        draw(grade, null);
      }
    },
  };
}
