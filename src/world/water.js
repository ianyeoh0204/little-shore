// Stage 1 ocean: radial mesh to the horizon, a few shared sine swells (CPU + GPU identical),
// scrolling procedural detail normals, Fresnel sky reflection, sun glint, shore foam.
// The seabed itself carries the underwater absorption (terrain.js); this surface adds reflection,
// glints, foam and the opaque deep body where no seabed is drawn.
// Public API (kept for Stage 3): createWater(shared, terrain) → { mesh, getWaterHeight(x,z), setParams({...}), update(t), setDetail() }
import * as THREE from 'three';
import { GLSL_NOISE, smoothstep, lerp, mulberry32 } from './noise.js';
import { GLSL_WATER_OPTICS } from './terrain.js';
import { QUALITY } from './quality.js';

// Swells: direction (x,z), amplitude (m), wavelength (m). Deep-water dispersion gives speed.
const WAVES = [
  { dir: [0.8, 0.6], amp: 0.2, len: 36, phase: 0.0 },
  { dir: [0.25, 1.0], amp: 0.11, len: 17, phase: 1.3 },
  { dir: [-0.6, 0.8], amp: 0.055, len: 9.5, phase: 2.1 },
  { dir: [0.95, -0.3], amp: 0.03, len: 5.2, phase: 4.0 },
];
for (const w of WAVES) {
  const l = Math.hypot(...w.dir);
  w.dir = [w.dir[0] / l, w.dir[1] / l];
  w.k = (2 * Math.PI) / w.len;
  w.omega = Math.sqrt(9.81 * w.k);
}
// Lagoon is calm; the open sea beyond the reef swells more.
const waveMask = (r) => lerp(0.16, 1, smoothstep(70, 135, r));

function radialGeometry(rings, segments, maxR = 7000) {
  // r_i = a (e^{b i} - 1): first ring ~0.35 m, last ring maxR
  let b = 0.02;
  for (let it = 0; it < 60; it++) {
    const a = 0.35 / (Math.exp(b) - 1);
    const rN = a * (Math.exp(b * rings) - 1);
    b *= rN > maxR ? 0.98 : 1.02;
  }
  const a = 0.35 / (Math.exp(b) - 1);
  const pos = [0, 0, 0];
  for (let i = 1; i <= rings; i++) {
    const r = Math.min(maxR, a * (Math.exp(b * i) - 1));
    for (let s = 0; s < segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      pos.push(Math.cos(t) * r, 0, Math.sin(t) * r);
    }
  }
  const idx = [];
  for (let s = 0; s < segments; s++) idx.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let i = 1; i < rings; i++) {
    const r0 = 1 + (i - 1) * segments, r1 = 1 + i * segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      idx.push(r0 + s, r0 + s1, r1 + s, r0 + s1, r1 + s1, r1 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), maxR);
  return g;
}

// Tileable slope map (dh/du, dh/dv) from integer-frequency sines.
function makeSlopeMap(size = 256, seed = 4) {
  const rand = mulberry32(seed);
  const comps = [];
  for (let i = 0; i < 48; i++) {
    const ang = rand() * Math.PI * 2;
    const f = 1 + Math.floor(Math.pow(rand(), 1.6) * 14);
    const m = Math.round(Math.cos(ang) * f), n = Math.round(Math.sin(ang) * f);
    if (!m && !n) continue;
    const mag = Math.hypot(m, n);
    comps.push({ m, n, a: 1 / Math.pow(mag, 1.9), p: rand() * Math.PI * 2 });
  }
  const sx = new Float32Array(size * size), sz = new Float32Array(size * size);
  let maxS = 0;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      let dx = 0, dz = 0;
      for (const c of comps) {
        const ph = 2 * Math.PI * (c.m * u + c.n * v) + c.p;
        const k = c.a * Math.cos(ph) * 2 * Math.PI;
        dx += k * c.m; dz += k * c.n;
      }
      sx[j * size + i] = dx; sz[j * size + i] = dz;
      maxS = Math.max(maxS, Math.abs(dx), Math.abs(dz));
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round((sx[i] / maxS * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round((sz[i] / maxS * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = /* glsl */ `
uniform float uTime, uWaveScale;
uniform vec4 uWaveA[4];   // dir.x, dir.z, amp, k
uniform vec2 uWaveB[4];   // omega, phase
varying vec3 vWPos;
varying vec2 vGrad;
void main() {
  vec3 p = position;
  float r = length(p.xz);
  float m = mix(0.16, 1.0, smoothstep(70.0, 135.0, r)) * uWaveScale;
  float h = 0.0;
  vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float ph = dot(uWaveA[i].xy, p.xz) * uWaveA[i].w - uWaveB[i].x * uTime + uWaveB[i].y;
    h += uWaveA[i].z * sin(ph);
    g += uWaveA[i].z * uWaveA[i].w * cos(ph) * uWaveA[i].xy;
  }
  p.y += h * m;
  vGrad = g * m;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const fragmentShader = /* glsl */ `
uniform float uTime, uDetail, uFoam, uWind, uExtent, uSpecVis, uEnvGain, uSparkle;
uniform sampler2D uSlopeMap, uHeightTex;
uniform samplerCube uEnv;
uniform vec3 uSunDir, uSunColor, uMoonDir, uMoonColor;
uniform vec3 fogColor;
uniform float fogDensity;
varying vec3 vWPos;
varying vec2 vGrad;
${GLSL_NOISE}
${GLSL_WATER_OPTICS}
vec2 slopeAt(vec2 p, float scale, vec2 vel) {
  return texture2D(uSlopeMap, p / scale + vel * uTime).xy * 2.0 - 1.0;
}
void main() {
  vec3 V = cameraPosition - vWPos;
  float dist = length(V);
  V /= dist;
  vec2 uv = vWPos.xz / uExtent * 0.5 + 0.5;
  float bed = texture2D(uHeightTex, clamp(uv, 0.0, 1.0)).r;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) bed = -60.0;
  float depth = max(vWPos.y - bed, 0.0);

  // Detail ripples: three scrolling layers; calmer in the very shallows; fade with distance.
  float calm = mix(0.35, 1.0, smoothstep(0.0, 1.2, depth));
  float fade = 1.0 / (1.0 + dist * 0.01);
  vec2 s = slopeAt(vWPos.xz, 6.5, vec2(0.021, 0.013)) * 0.55
         + slopeAt(vWPos.xz, 2.6, vec2(-0.03, 0.024)) * 0.35 * uDetail
         + slopeAt(vWPos.xz, 21.0, vec2(0.007, -0.011)) * 0.5;
  vec2 slope = vGrad + s * 0.16 * uWind * calm * mix(0.35, 1.0, fade);
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  F = min(F, 0.9);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = textureLod(uEnv, R, 1.0 + 3.0 * (1.0 - fade)).rgb * uEnvGain;
  // reflect the sky as deep as it is shown (the capture is unsaturated)
  refl = max(mix(vec3(dot(refl, vec3(0.2126, 0.7152, 0.0722))), refl, 1.35), 0.0);

  // ---- Sun on the water ----
  // Low sun (golden hour, sunset): the classic broken glitter road, a tight rippled reflection core.
  // Higher sun (late morning … afternoon): no mirror core — on the calm lagoon it read as a white smear —
  // but a glitter path of crisp, short-lived sparkles whose density follows the sun's reflection lobe,
  // over a soft warm sheen that stays well below white.
  float sunOn = uSpecVis * step(0.0, uSunDir.y + 0.02);
  float highSun = smoothstep(0.13, 0.32, uSunDir.y);
  vec3 H = normalize(uSunDir + V);
  float NdH = max(dot(N, H), 0.0);
  vec3 spec = uSunColor * (pow(NdH, 1400.0) * 90.0 + pow(NdH, 160.0) * 1.2) * (1.0 - highSun) * sunOn;
  {
    // reflection lobe of the swell-scale surface: facets tilted up to ~0.13 rad catch the sun
    vec3 Nm = normalize(vec3(-vGrad.x - s.x * 0.05, 1.0, -vGrad.y - s.y * 0.05));
    float ch = max(dot(Nm, H), 1e-3);
    float t2 = (1.0 - ch * ch) / (ch * ch);
    float lobe = exp(-t2 / 0.017);
    float lobeWide = exp(-t2 / 0.09);
    vec3 sunW = uSunColor * vec3(1.0, 0.86, 0.66);
    spec += sunW * (lobe * 0.1 + lobeWide * 0.03) * highSun * sunOn;
    // crisp glitter: fine cells near you, coarser ones further out; each cell may hold a short-lived sparkle
    float shallowOk = smoothstep(0.08, 0.45, depth);
    // sparkles are drawn round on screen: squash the cell coordinate along the view direction by the grazing angle
    vec2 vh = normalize(V.xz + 1e-5);
    float graze = clamp(V.y, 0.06, 1.0);
    for (int L = 0; L < 2; L++) {
      float cs = L == 0 ? 4.5 : 1.3;
      vec2 gp = vWPos.xz * cs + vec2(0.31, -0.19) * uTime * 0.25 * cs;
      vec2 cell = floor(gp);
      float r1 = lsHash12(cell + float(L) * 17.0);
      float rate = 0.9 + r1 * 1.6;
      float ph = uTime * rate + r1 * 9.0;
      float slot = floor(ph);
      float r2 = lsHash12(cell + slot * 1.37 + 5.3);
      vec2 jit = vec2(lsHash12(cell + slot * 0.71 + 2.1), lsHash12(cell - slot * 0.53 + 8.4)) - 0.5;
      vec2 f0 = fract(gp) - 0.5 - jit * 0.5;
      vec2 f = vec2(dot(f0, vec2(-vh.y, vh.x)), dot(f0, vh) * graze);
      float d = length(f);
      float rr = (L == 0 ? min(0.1, 0.015 * dist) : min(0.085, 0.0045 * dist)) * clamp(graze * 3.0, 0.35, 1.0); // about the same few pixels at any distance
      float aa = max(fwidth(d), 1e-4);
      float dotv = 1.0 - smoothstep(rr - aa, rr + aa, d);
      // a little four-point star on the coarse sparkles
      if (L == 1) dotv = max(dotv, (1.0 - smoothstep(0.0, aa * 1.2 + 0.006, min(abs(f.x), abs(f.y)))) * (1.0 - smoothstep(0.0, 0.24, d)) * 0.7);
      float sub = clamp(rr / aa, 0.0, 1.0); // sub-pixel sparkles fade out instead of flickering
      float life = sin(3.14159 * fract(ph));
      float on = step(r2, lobe * (L == 0 ? 0.5 : 0.42));
      float band = L == 0 ? 1.0 - smoothstep(12.0, 28.0, dist) : smoothstep(9.0, 16.0, dist) * (1.0 - smoothstep(80.0, 160.0, dist));
      spec += uSunColor * on * dotv * sub * life * life * band * shallowOk * 6.0 * highSun * sunOn;
    }
  }
  // stylised sparkles: little twinkling stars of light scattered over the sun's (or moon's) path on the sea
  {
    vec2 cell = floor(vWPos.xz * 1.1);
    float r = lsHash12(cell);
    vec2 f = fract(vWPos.xz * 1.1) - 0.5 - (vec2(lsHash12(cell + 3.1), lsHash12(cell + 7.7)) - 0.5) * 0.6;
    float tw = pow(max(0.0, sin(uTime * (2.0 + r * 3.0) + r * 60.0)), 12.0);
    float pt = 1.0 - smoothstep(0.0, 0.12, length(f));
    float path = pow(max(dot(normalize(vec3(vGrad.x * -1.0, 1.0, -vGrad.y)), H), 0.0), 40.0);
    float spark = step(0.86, r) * tw * pt * path * fade * smoothstep(0.3, 1.5, depth) * uSparkle * (1.0 - highSun);
    spec += uSunColor * spark * 6.0 * sunOn;
    // a wider scatter of brighter, star-shaped glints that read across the lagoon (anime sea sparkle)
    vec2 sq = vWPos.xz * 0.55 + vec2(uTime * 0.05, -uTime * 0.035);
    vec2 sc = floor(sq);
    float sr = lsHash12(sc + 19.3);
    vec2 sf = fract(sq) - 0.5 - (vec2(lsHash12(sc + 1.7), lsHash12(sc + 5.1)) - 0.5) * 0.6;
    float star = max(1.0 - smoothstep(0.0, 0.05, length(sf)), (1.0 - smoothstep(0.0, 0.012, min(abs(sf.x), abs(sf.y)))) * (1.0 - smoothstep(0.0, 0.2, length(sf))));
    float tw2 = pow(max(0.0, sin(uTime * (1.3 + sr * 2.0) + sr * 40.0)), 10.0);
    float wide = pow(max(dot(normalize(vec3(-vGrad.x, 1.0, -vGrad.y)), H), 0.0), 7.0);
    spec += uSunColor * step(0.9, sr) * star * tw2 * wide * fade * smoothstep(0.5, 2.0, depth) * uSparkle * mix(2.2, 1.2, highSun) * sunOn;
  }
  // the moon's path: a broad, glittering road of light toward the moon when it is up
  if (uMoonColor.r + uMoonColor.g + uMoonColor.b > 0.001) {
    vec3 Hm = normalize(uMoonDir + V);
    float NdHm = max(dot(N, Hm), 0.0);
    vec2 mc = floor(vWPos.xz * 0.9);
    float mr = lsHash12(mc + 41.0);
    vec2 mf = fract(vWPos.xz * 0.9) - 0.5;
    float glit = step(0.7, mr) * (1.0 - smoothstep(0.0, 0.14, length(mf))) * pow(max(0.0, sin(uTime * (2.0 + mr * 3.0) + mr * 50.0)), 6.0);
    float road = pow(max(dot(normalize(vec3(-vGrad.x, 1.0, -vGrad.y)), Hm), 0.0), 26.0);
    spec += uMoonColor * (pow(NdHm, 90.0) * 1.6 + pow(NdHm, 900.0) * 14.0 + glit * road * 5.0) * fade;
  }

  // Deep body (only where the seabed falls away — terrain shades the shallow seabed itself).
  float bodyA = smoothstep(16.0, 28.0, depth);
  vec3 deep = lsScatter(depth);

  // Shore foam: a soft lapping band at the waterline.
  float lap = 0.06 * sin(uTime * 0.9 + vWPos.x * 0.15 + vWPos.z * 0.1) + 0.04 * sin(uTime * 1.7 + vWPos.z * 0.3);
  float band = 1.0 - smoothstep(0.0, 0.13 + lap * 0.6, depth);
  float fn = lsNoise(vWPos.xz * 2.2 + vec2(uTime * 0.15, -uTime * 0.11)) * 0.6 + lsNoise(vWPos.xz * 7.0 - uTime * 0.2) * 0.4;
  float foamA = band * smoothstep(0.35, 0.7, fn + band * 0.35) * uFoam;
  // gentle foam lines rolling in toward the beach (soft, broken, fading as they reach deeper water)
  {
    float wv = depth * 2.2 + uTime * 0.16 + lsNoise(vWPos.xz * 0.35) * 0.6;
    float line = 1.0 - smoothstep(0.015, 0.07, abs(fract(wv) - 0.5));
    float broken = smoothstep(0.42, 0.62, lsNoise(vWPos.xz * vec2(1.3, 0.9) + vec2(uTime * 0.05, 0.0)) * 0.7 + lsNoise(vWPos.xz * 4.0) * 0.3);
    float lines = line * broken * (1.0 - smoothstep(0.12, 0.85, depth)) * smoothstep(0.03, 0.12, depth);
    foamA = max(foamA, lines * 0.8 * uFoam);
  }
  vec3 skyAmb = textureLod(uEnv, vec3(0.0, 1.0, 0.0), 6.0).rgb;
  vec3 foamCol = vec3(0.92, 0.94, 0.95) * (uSunColor * max(uSunDir.y, 0.0) * 0.32 + skyAmb * 1.2);

  vec3 col = deep * bodyA * (1.0 - F) + refl * F + spec;
  float a = 1.0 - (1.0 - F) * (1.0 - bodyA);
  float specA = clamp(dot(spec, vec3(0.3, 0.5, 0.2)) * 0.6, 0.0, 1.0);
  a = 1.0 - (1.0 - a) * (1.0 - specA);
  col = mix(col, foamCol, foamA * 0.85);
  a = mix(a, 1.0, foamA * 0.85);
  a *= smoothstep(0.0, 0.035, depth);
  // un-premultiply before tone mapping / sRGB encoding, normal alpha blending does the rest
  gl_FragColor = vec4(col / max(a, 1e-3), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogF);
}`;

export function createWater(shared, terrain) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uTime: shared.uTime,
    uSunDir: shared.uSunDir,
    uSunColor: shared.uSunColor,
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonColor: { value: new THREE.Color(0, 0, 0) },
    uWaterAbsorb: shared.uWaterAbsorb,
    uScatterShallow: shared.uScatterShallow,
    uScatterDeep: shared.uScatterDeep,
    uWaveScale: { value: 1 },
    uWaveA: { value: WAVES.map((w) => new THREE.Vector4(w.dir[0], w.dir[1], w.amp, w.k)) },
    uWaveB: { value: WAVES.map((w) => new THREE.Vector2(w.omega, w.phase)) },
    uDetail: { value: QUALITY.waterDetail },
    uFoam: { value: 1 },
    uWind: { value: 1 },
    uSpecVis: { value: 1 },
    uEnvGain: { value: 1 },
    uSparkle: { value: 1 },
    uExtent: { value: terrain.extent },
    uSlopeMap: { value: makeSlopeMap() },
    uHeightTex: { value: terrain.heightTex },
    uEnv: { value: null },
  });
  const material = new THREE.ShaderMaterial({
    name: 'Water',
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(radialGeometry(QUALITY.waterRings, QUALITY.waterSegments), material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.name = 'water';

  // Base params (setParams, for later stages/tuning) multiplied by weather factors (setWeather, every frame).
  const base = { waveScale: 1, wind: 1, foam: 1, detail: QUALITY.waterDetail, specular: 1, envGain: 1 };
  const weather = { waveScale: 1, wind: 1, specular: 1 };
  function apply() {
    uniforms.uWaveScale.value = base.waveScale * weather.waveScale;
    uniforms.uWind.value = base.wind * weather.wind;
    uniforms.uSpecVis.value = base.specular * weather.specular;
    uniforms.uFoam.value = base.foam;
    uniforms.uDetail.value = base.detail;
    uniforms.uEnvGain.value = base.envGain;
  }
  function getWaterHeight(x, z, t = shared.uTime.value) {
    const m = waveMask(Math.hypot(x, z)) * uniforms.uWaveScale.value;
    let h = 0;
    for (const w of WAVES) h += w.amp * Math.sin((w.dir[0] * x + w.dir[1] * z) * w.k - w.omega * t + w.phase);
    return h * m;
  }

  return {
    mesh,
    uniforms,
    getWaterHeight,
    // { waveScale, wind, foam, detail, specular, envGain } — persistent base values
    setParams(p = {}) {
      for (const k of Object.keys(base)) if (p[k] !== undefined) base[k] = p[k];
      apply();
    },
    // weather multipliers, set by world.update each frame
    setWeather(w = {}) {
      Object.assign(weather, w);
      apply();
    },
    setEnv(cubeTex) { uniforms.uEnv.value = cubeTex; },
    setDetail() {
      mesh.geometry.dispose();
      mesh.geometry = radialGeometry(QUALITY.waterRings, QUALITY.waterSegments);
      base.detail = QUALITY.waterDetail;
      apply();
    },
  };
}
