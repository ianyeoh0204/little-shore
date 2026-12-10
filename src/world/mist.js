// Layered sea mist: a few soft, slowly drifting bands of haze low over the water, in rings around you
// at increasing distances, so the karst islands stand in layers of mist. Coloured from the fog/horizon
// colour each frame (peach at golden hour, blue-grey by day, deep blue at night). High quality only.
import * as THREE from 'three';
import { GLSL_NOISE } from './noise.js';
import { QUALITY, onQualityChange } from './quality.js';

const LAYERS = [
  { r: 260, h: 18, a: 0.22 },
  { r: 480, h: 32, a: 0.3 },
  { r: 820, h: 50, a: 0.36 },
  { r: 1350, h: 80, a: 0.42 },
];

export function createMist() {
  const group = new THREE.Group();
  group.name = 'mist';
  const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.6, 0.7, 0.8) }, uAmount: { value: 1 } };
  const mats = [];
  LAYERS.forEach((L, i) => {
    const g = new THREE.CylinderGeometry(L.r, L.r, L.h, 96, 1, true).translate(0, L.h / 2 - 2, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...u, uA: { value: L.a }, uSeed: { value: i * 17.3 } },
      vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
uniform float uTime, uA, uSeed, uAmount;
uniform vec3 uColor;
varying vec2 vUv;
varying vec3 vW;
${GLSL_NOISE}
void main() {
  // soft vertical falloff (dense at the water, nothing at the top) and slow drifting wisps around the ring
  float v = vUv.y;
  float vert = smoothstep(0.0, 0.3, v) * (1.0 - smoothstep(0.3, 1.0, v));
  float n = lsNoise(vec2(vUv.x * 12.0 + uTime * 0.003 + uSeed, v * 1.3 + uSeed)) * 0.65 + lsNoise(vec2(vUv.x * 31.0 - uTime * 0.005, v * 2.5)) * 0.35;
  float a = vert * (0.35 + 0.65 * n) * uA * uAmount;
  gl_FragColor = vec4(uColor, a);
}`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    mats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  const apply = () => { group.visible = !!QUALITY.mist; };
  apply();
  onQualityChange(apply);
  return {
    group,
    // fogColor: linear HDR horizon colour; amount: 0..1 (more in cloudy/rain)
    update(t, camPos, fogColor, amount = 1) {
      group.position.set(camPos.x, 0, camPos.z);
      for (const m of mats) {
        m.uniforms.uTime.value = t;
        m.uniforms.uColor.value.copy(fogColor);
        m.uniforms.uAmount.value = amount;
      }
    },
  };
}
