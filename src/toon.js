// Comic-style shading: hard light/shadow bands, halftone dots in the shade, and ink outlines.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Shared by every comic material, updated by the sky each time the sun moves.
export const lighting = {
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() },
  uSunColor: { value: new THREE.Color('#fff3df') },
  uAmbient: { value: new THREE.Color('#a8bedf') },
  uDotScale: { value: 5.0 },
  uHalftone: { value: 1.0 },
};

// Warm glow for windows and lanterns at night.
export const glow = { value: new THREE.Color(0, 0, 0) };

export const outlineUniforms = {
  uWidth: { value: 2.0 },
  uResolution: { value: new THREE.Vector2(1, 1) },
  uInk: { value: new THREE.Color('#1d1b2b') },
};

const toonVert = /* glsl */ `
varying vec3 vN;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const toonFrag = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uGlow;
uniform float uGlowAmt;
uniform float uDotScale;
uniform float uHalftone;
varying vec3 vN;

void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, normalize(uSunDir));

  // Two hard bands: lit and a small highlight.
  float lit = smoothstep(0.0, 0.06, ndl);
  float hi = smoothstep(0.55, 0.62, ndl);
  vec3 col = uColor * (uAmbient + uSunColor * (0.6 * lit + 0.18 * hi));

  // Halftone dots that grow as the surface turns away from the light.
  vec2 p = gl_FragCoord.xy / uDotScale;
  p = vec2(p.x - p.y, p.x + p.y) * 0.7071;
  float d = length(fract(p) - 0.5);
  float shade = clamp(0.35 - ndl * 1.2, 0.0, 1.0);
  float r = 0.55 * sqrt(shade);
  float dotMask = 1.0 - smoothstep(r - 0.07, r + 0.07, d);
  col *= 1.0 - dotMask * 0.3 * uHalftone;

  col += uGlow * uGlowAmt;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const materials = new Map();

export function toon(color, { glowAmt = 0 } = {}) {
  const key = `${color}|${glowAmt}`;
  if (materials.has(key)) return materials.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...lighting,
      uColor: { value: new THREE.Color(color) },
      uGlow: glow,
      uGlowAmt: { value: glowAmt },
    },
    vertexShader: toonVert,
    fragmentShader: toonFrag,
  });
  materials.set(key, m);
  return m;
}

// Ink outline: a slightly inflated back-face copy of the shape, inflated in screen pixels
// so the line stays the same thickness near and far.
const outlineMat = new THREE.ShaderMaterial({
  uniforms: outlineUniforms,
  side: THREE.BackSide,
  vertexShader: /* glsl */ `
    uniform float uWidth;
    uniform vec2 uResolution;
    void main() {
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec3 nv = normalize(normalMatrix * normal);
      vec2 dir = nv.xy;
      float l = length(dir);
      dir = l > 1e-4 ? dir / l : vec2(0.0);
      clip.xy += dir * uWidth * clip.w * 2.0 / uResolution;
      gl_Position = clip;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uInk;
    void main() {
      gl_FragColor = vec4(uInk, 1.0);
      #include <colorspace_fragment>
    }`,
});

const outlineGeos = new WeakMap();
const outlineMeshes = [];

function smoothCopy(geo) {
  if (outlineGeos.has(geo)) return outlineGeos.get(geo);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.getAttribute('position').clone());
  if (geo.index) g.setIndex(geo.index.clone());
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  outlineGeos.set(geo, merged);
  return merged;
}

export function withOutline(mesh) {
  const o = new THREE.Mesh(smoothCopy(mesh.geometry), outlineMat);
  o.raycast = () => {};
  mesh.add(o);
  outlineMeshes.push(o);
  return mesh;
}

export function setOutlines(on) {
  for (const o of outlineMeshes) o.visible = on;
}

// Faceted low-poly look: each face gets its own flat normal.
export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

// A comic mesh in one call.
export function part(geo, color, { outline = true, glowAmt = 0, smooth = false } = {}) {
  const m = new THREE.Mesh(smooth ? geo : flat(geo), toon(color, { glowAmt }));
  if (outline) withOutline(m);
  return m;
}
