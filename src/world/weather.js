// Rain streaks and snowflakes in a box that follows the camera (wrapped in the vertex shader).
// Nothing falls inside the hut.
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

const BOX = new THREE.Vector3(26, 14, 26);

const common = /* glsl */ `
uniform float uTime, uSpeed;
uniform vec3 uCam, uBox, uDrift;
uniform vec4 uHut;    // minX, minZ, maxX, maxZ (roofed area)
uniform float uHutTop;
attribute vec3 aSeed;
vec3 particlePos(float timeOffset) {
  float t = uTime + timeOffset;
  vec3 w = vec3(aSeed.x * uBox.x + uDrift.x * t, aSeed.y * uBox.y - uSpeed * t, aSeed.z * uBox.z + uDrift.z * t);
  return uCam + (fract((w - uCam) / uBox + 0.5) - 0.5) * uBox;
}
float underRoof(vec3 p) {
  return step(uHut.x, p.x) * step(p.x, uHut.z) * step(uHut.y, p.z) * step(p.z, uHut.w) * step(p.y, uHutTop);
}
`;

export function createWeather(hutBounds) {
  const group = new THREE.Group();
  group.name = 'weather';
  const hut = new THREE.Vector4(hutBounds.minX, hutBounds.minZ, hutBounds.maxX, hutBounds.maxZ);

  // Rain: line segments; each drop has two vertices (head/tail) sharing a seed.
  const N = 16000;
  const rand = mulberry32(3);
  const seeds = new Float32Array(N * 2 * 3), ends = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const s = [rand(), rand(), rand()];
    for (let k = 0; k < 2; k++) { seeds.set(s, (i * 2 + k) * 3); ends[i * 2 + k] = k; }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
  rg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  rg.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
  const rainU = {
    uTime: { value: 0 }, uSpeed: { value: 8.5 }, uCam: { value: new THREE.Vector3() }, uBox: { value: BOX },
    uDrift: { value: new THREE.Vector3(1.2, 0, 0.6) }, uHut: { value: hut }, uHutTop: { value: hutBounds.top },
    uColor: { value: new THREE.Color(0.6, 0.65, 0.72) }, uAmount: { value: 0 },
  };
  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainU,
    vertexShader: common + /* glsl */ `
attribute float aEnd;
varying float vA;
uniform float uAmount;
void main() {
  vec3 p = particlePos(0.0);
  vec3 vel = vec3(uDrift.x, -uSpeed, uDrift.z);
  p -= vel * 0.05 * aEnd;
  float keep = step(aSeed.x * 0.97 + aSeed.z * 0.03, uAmount) * (1.0 - underRoof(p));
  vA = keep * (aEnd < 0.5 ? 1.0 : 0.15);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  if (keep < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  gl_FragColor = vec4(uColor, vA * 0.5);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const rain = new THREE.LineSegments(rg, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 10;
  group.add(rain);

  // Snow: points with a soft round sprite and a little sideways drift.
  const S = 6000;
  const sseeds = new Float32Array(S * 3);
  for (let i = 0; i < S * 3; i++) sseeds[i] = rand();
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S * 3), 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(sseeds, 3));
  const snowU = {
    uTime: rainU.uTime, uSpeed: { value: 0.9 }, uCam: rainU.uCam, uBox: { value: new THREE.Vector3(30, 16, 30) },
    uDrift: { value: new THREE.Vector3(0.4, 0, 0.2) }, uHut: { value: hut }, uHutTop: { value: hutBounds.top },
    uColor: { value: new THREE.Color(0.9, 0.92, 0.96) }, uAmount: { value: 0 }, uPx: { value: 1 },
  };
  const snowMat = new THREE.ShaderMaterial({
    uniforms: snowU,
    vertexShader: common + /* glsl */ `
uniform float uAmount, uPx;
varying float vA;
void main() {
  vec3 p = particlePos(0.0);
  p.x += 0.35 * sin(uTime * 0.7 + aSeed.z * 40.0);
  p.z += 0.35 * cos(uTime * 0.6 + aSeed.x * 40.0);
  float keep = step(aSeed.x, uAmount) * (1.0 - underRoof(p));
  vA = keep;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (0.035 + 0.03 * aSeed.y) * 900.0 / max(-mv.z, 0.5);
  if (keep < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.15, 0.5, d)) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a * 0.9);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  const snow = new THREE.Points(sg, snowMat);
  snow.frustumCulled = false;
  snow.renderOrder = 10;
  group.add(snow);

  let rainAmt = 0, snowAmt = 0;
  return {
    group,
    // look: lookFor() values; light: scene ambient brightness (linear) for tinting
    update(dt, t, camPos, look, light, pixelRatio) {
      rainAmt += (look.rain - rainAmt) * Math.min(1, dt * 0.8);
      snowAmt += (look.snow - snowAmt) * Math.min(1, dt * 0.8);
      rainU.uTime.value = t;
      rainU.uCam.value.copy(camPos);
      rainU.uAmount.value = rainAmt;
      snowU.uAmount.value = snowAmt;
      snowU.uPx.value = pixelRatio;
      const w = look.wind;
      rainU.uDrift.value.set(1.0 * w, 0, 0.5 * w);
      snowU.uDrift.value.set(0.35 * w, 0, 0.15 * w);
      rainU.uColor.value.setRGB(0.85, 0.88, 0.95).multiplyScalar(Math.max(0.12, light * 2.6));
      snowU.uColor.value.setRGB(0.92, 0.94, 0.98).multiplyScalar(Math.max(0.08, light));
      rain.visible = rainAmt > 0.01;
      snow.visible = snowAmt > 0.01;
    },
  };
}
