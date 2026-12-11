// Island terrain: one CPU height function (the single source of truth), baked into
//  - a mesh with a material-mask attribute (reef patches, exposed rock, grass bias),
//  - a half-float height texture the water shader uses for depth.
// The terrain shader blends sand / wet sand / grass / soil / rock and applies underwater
// absorption + scattering + simple caustics to the seabed (so shallow water reads clear → turquoise → blue).
import * as THREE from 'three';
import { makeSimplex2, fbm2, smoothstep, lerp, GLSL_NOISE } from './noise.js';
import { HUT, SEA_LEVEL } from './layout.js';
import { QUALITY } from './quality.js';

const sA = makeSimplex2(11), sB = makeSimplex2(23), sC = makeSimplex2(37), sD = makeSimplex2(41);

export const TERRAIN_EXTENT = 170; // half-size of the meshed/baked square (m)

const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const gauss = (d, w) => Math.exp(-(d / w) * (d / w));

// Coastline radius as a function of angle (atan2(z, x)). A small island (~35 × 31 m above the waterline): a beach in front
// of the hut (south) and a sandy spit to the east; greenery behind (north); rocks on the west.
export function coastRadius(theta) {
  const c = Math.cos(theta), s = Math.sin(theta);
  let R = 15.2;
  R += 1.0 * gauss(angDiff(theta, Math.PI / 2), 0.7);   // south beach in front of the hut
  R += 4.5 * gauss(angDiff(theta, 0.25), 0.45);         // east sandy spit
  R -= 1.5 * gauss(angDiff(theta, -Math.PI / 2), 0.8);  // the back (north) is a little closer
  R += 1.2 * sA(c * 1.2 + 5, s * 1.2 + 5) + 0.6 * sA(c * 3.1 + 1, s * 3.1 + 1);
  return R;
}

// Signed distance-ish to the coast (positive inland).
function coastDist(x, z) {
  const r = Math.hypot(x, z);
  return coastRadius(Math.atan2(z, x)) - r;
}

function rectDist(x, z, x0, x1, z0, z1) {
  const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

// Returns { h, reef, rock, grass } — terrain height and material masks.
function sample(x, z) {
  const d = coastDist(x, z);
  let h, reef = 0, rock = 0, grass = 0;
  if (d >= 0) {
    h = 1.55 * (1 - Math.exp(-d / 5.5));
    // gentle undulation inland
    const inland = smoothstep(5, 11, d);
    h += inland * (0.25 * fbm2(sB, x * 0.06, z * 0.06, 4) + 0.15);
    // a low green rise behind the hut
    h += 2.3 * gauss(Math.hypot(x + 1.5, z + 10.5), 6.0) * (0.85 + 0.3 * fbm2(sC, x * 0.08, z * 0.08, 3));
    // a few rocky bits on the rise
    const rn = fbm2(sD, x * 0.12, z * 0.12, 4);
    rock = smoothstep(0.2, 0.45, rn) * smoothstep(2.6, 3.4, h);
    h += rock * 0.5 * (0.6 + rn);
    grass = 0.25 * fbm2(sA, x * 0.11 + 9, z * 0.11, 3);
  } else {
    const o = -d;
    h = -(1.0 * (1 - Math.exp(-o / 6)) + 0.03 * o);
    const reefEdge = 46 + 7 * sB(x * 0.015 + 3, z * 0.015);
    h -= 30 * smoothstep(reefEdge, reefEdge + 24, o);
    // dark coral / rock patches in the lagoon
    const pn = fbm2(sC, x * 0.055 + 31, z * 0.055 - 7, 4);
    reef = smoothstep(0.18, 0.4, pn) * smoothstep(4, 10, o) * (1 - smoothstep(reefEdge - 6, reefEdge + 4, o));
    h += reef * (0.35 + 0.25 * sD(x * 0.4, z * 0.4));
    // sand ripples (small)
    h += 0.04 * sA(x * 0.7, z * 0.5) * smoothstep(1, 6, o);
  }
  // small-scale bumps everywhere
  h += 0.025 * sB(x * 0.35, z * 0.35);
  // flatten the hut pad (incl. porch and steps), sand underneath
  const hx0 = HUT.x - HUT.w / 2 - 1.0, hx1 = HUT.x + HUT.w / 2 + 1.0;
  const hz0 = HUT.z - HUT.d / 2 - 1.0, hz1 = HUT.z + HUT.d / 2 + HUT.porchDepth + 1.4;
  const w = 1 - smoothstep(0, 2.5, rectDist(x, z, hx0, hx1, hz0, hz1));
  h = lerp(h, HUT.ground, w);
  rock *= 1 - w;
  grass -= w * 0.6;
  return { h, reef, rock, grass };
}

export function heightAt(x, z) { return sample(x, z).h; }
// 0..1: how much of the dark coral/rock reef patch is here (lagoon floor)
export function reefAt(x, z) { return sample(x, z).reef; }

export function normalAt(x, z, e = 0.3, out = new THREE.Vector3()) {
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}

// Grid coordinate mapping: dense near the island, coarse toward the edge.
const mapU = (u) => TERRAIN_EXTENT * (0.33 * u + 0.67 * u * u * u);

function buildGeometry(N) {
  const verts = (N + 1) * (N + 1);
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  const mask = new Float32Array(verts * 3);
  const n = new THREE.Vector3();
  let i = 0;
  for (let iz = 0; iz <= N; iz++) {
    const z = mapU((iz / N) * 2 - 1);
    for (let ix = 0; ix <= N; ix++) {
      const x = mapU((ix / N) * 2 - 1);
      const s = sample(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = s.h; pos[i * 3 + 2] = z;
      normalAt(x, z, 0.35, n);
      nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
      mask[i * 3] = s.reef; mask[i * 3 + 1] = s.rock; mask[i * 3 + 2] = s.grass;
      i++;
    }
  }
  const idx = new Uint32Array(N * N * 6);
  let k = 0;
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const a = iz * (N + 1) + ix, b = a + 1, c = a + N + 1, d = c + 1;
      // alternate diagonals for a less directional look
      if ((ix + iz) & 1) { idx.set([a, c, b, b, c, d], k); } else { idx.set([a, c, d, a, d, b], k); }
      k += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aMask', new THREE.BufferAttribute(mask, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function buildHeightTexture(size = 512) {
  const data = new Uint16Array(size * size);
  for (let j = 0; j < size; j++) {
    const z = ((j + 0.5) / size * 2 - 1) * TERRAIN_EXTENT;
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size * 2 - 1) * TERRAIN_EXTENT;
      data[j * size + i] = THREE.DataUtils.toHalfFloat(heightAt(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Shared GLSL for underwater light (also used by the water surface for its deep colour).
export const GLSL_WATER_OPTICS = /* glsl */ `
uniform vec3 uWaterAbsorb;
uniform vec3 uScatterShallow;
uniform vec3 uScatterDeep;
vec3 lsScatter(float depth) { return mix(uScatterShallow, uScatterDeep, smoothstep(2.5, 14.0, depth)); }
`;

export function createTerrain(shared) {
  const geometry = buildGeometry(QUALITY.terrainSegments);
  const heightTex = buildHeightTexture(512);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: shared.uTime,
      uSunColor: shared.uSunColor,
      uSunDir: shared.uSunDir,
      uWaterAbsorb: shared.uWaterAbsorb,
      uScatterShallow: shared.uScatterShallow,
      uScatterDeep: shared.uScatterDeep,
      uCaustic: shared.uCaustic,
      uWet: shared.uWet,
      uFoot: shared.uFoot,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aMask;
varying vec3 vWPos;
varying vec3 vMask;
varying vec3 vWN;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vMask = aMask;
vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
varying vec3 vMask;
varying vec3 vWN;
uniform float uTime, uCaustic, uWet;
uniform vec2 uFoot[4]; // a trail of footprints: steps → beach → pier
float lsFootprints(vec2 p) {
  // (cheap early-out: most of the island is nowhere near the trail)
  vec2 lo = min(min(uFoot[0], uFoot[1]), min(uFoot[2], uFoot[3])) - 0.4, hi = max(max(uFoot[0], uFoot[1]), max(uFoot[2], uFoot[3])) + 0.4;
  if (any(lessThan(p, lo)) || any(greaterThan(p, hi))) return 0.0;
  float m = 0.0;
  float acc = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 a = uFoot[i], b = uFoot[i + 1];
    vec2 d = b - a; float L = length(d); vec2 dir = d / L; vec2 nrm = vec2(-dir.y, dir.x);
    vec2 q = p - a; float t = dot(q, dir); float s = dot(q, nrm);
    if (t < 0.0 || t > L || abs(s) > 0.25) { acc += L; continue; }
    float stp = 0.38; float k = floor((t + acc) / stp);
    float side = mod(k, 2.0) * 2.0 - 1.0;
    float wob = sin(k * 1.7) * 0.03;
    vec2 c = vec2((k + 0.5) * stp - acc, side * 0.1 + wob);
    vec2 lp = vec2(t, s) - c;
    float toe = length((lp - vec2(0.035, 0.0)) / vec2(0.07, 0.045));
    float heel = length((lp + vec2(0.06, 0.0)) / vec2(0.045, 0.035));
    m = max(m, 1.0 - smoothstep(0.75, 1.0, min(toe, heel)));
    acc += L;
  }
  return m;
}
uniform vec3 uSunColor, uSunDir;
${GLSL_NOISE}
${GLSL_WATER_OPTICS}
float lsCaustic(vec2 p, float t) {
  float n = lsNoise(p * 1.7 + vec2(t * 0.22, t * 0.14)) + lsNoise(p * 2.6 - vec2(t * 0.17, -t * 0.2) + 5.0);
  float c = pow(1.0 - abs(sin(n * 5.5)), 10.0);
  float n2 = lsNoise(p * 3.1 + vec2(-t * 0.25, t * 0.2) + 11.0);
  return c * (0.6 + 0.8 * n2);
}`)
      .replace('#include <map_fragment>', `
vec3 wp = vWPos;
float h = wp.y;
float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
float n1 = lsFbm(wp.xz * 0.07);
float n2 = lsNoise(wp.xz * 0.8);
float n3 = lsNoise(wp.xz * 6.5);
float n4 = lsNoise(wp.xz * 23.0);
// warm, soft stylised sand: honey-cream with gentle drifts and wind-ripple bands
vec3 drySand = mix(vec3(0.8, 0.64, 0.44), vec3(0.86, 0.72, 0.52), n1) * (0.9 + 0.08 * n2 + 0.04 * n3 + 0.05 * n4);
drySand *= 0.95 + 0.05 * sin(dot(wp.xz, vec2(1.6, 6.2)) + n1 * 7.0);
vec3 wetSand = vec3(0.40, 0.31, 0.2) * (0.92 + 0.12 * n2 + 0.05 * n4);
vec3 seaSand = vec3(0.86, 0.8, 0.62) * (0.88 + 0.14 * n1 + 0.06 * n3);
seaSand *= 0.93 + 0.07 * sin(dot(wp.xz, vec2(1.7, 4.3)) + n2 * 6.0);
vec3 grass = mix(vec3(0.08, 0.2, 0.06), vec3(0.2, 0.34, 0.1), n1) * (0.85 + 0.3 * n2 + 0.08 * n4);
vec3 soil = vec3(0.16, 0.10, 0.055) * (0.8 + 0.4 * n3);
vec3 rockC = mix(vec3(0.36, 0.34, 0.31), vec3(0.2, 0.2, 0.19), n2) * (0.8 + 0.35 * n3);
rockC = mix(rockC, vec3(0.1, 0.14, 0.05), smoothstep(0.55, 0.9, vWN.y) * 0.5 * n1);
vec3 reefC = mix(vec3(0.09, 0.085, 0.05), vec3(0.2, 0.15, 0.09), n2) * (0.8 + 0.4 * n4);
vec3 col = drySand;
float above = smoothstep(-0.12, 0.02, h);
float wetMask = above * (1.0 - smoothstep(0.18, 0.42 + 0.12 * n2, h));
wetMask = max(wetMask, uWet * above);
col = mix(col, wetSand, wetMask);
float foot = h > 0.15 ? lsFootprints(wp.xz) * above * smoothstep(0.15, 0.4, h) : 0.0;
col *= 1.0 - 0.28 * foot;
col = mix(col, seaSand, 1.0 - above);
col = mix(col, reefC, vMask.x);
// meadow ground (matches meadow.js: green inland, the open beach in front of the hut stays sand, a sandy hut pad)
float frontB = smoothstep(${(HUT.z + HUT.d / 2 + HUT.porchDepth + 0.6 - 1.5).toFixed(2)}, ${(HUT.z + HUT.d / 2 + HUT.porchDepth + 0.6 + 1.5).toFixed(2)}, wp.z) * (1.0 - smoothstep(8.0, 11.0, abs(wp.x - 1.5)));
vec2 padD = max(abs(wp.xz - vec2(${HUT.x.toFixed(2)}, ${(HUT.z + HUT.porchDepth / 2).toFixed(2)})) - vec2(${(HUT.w / 2 + 0.6).toFixed(2)}, ${(HUT.d / 2 + HUT.porchDepth / 2 + 0.9).toFixed(2)}), 0.0);
float pad = 1.0 - smoothstep(0.0, 1.2, length(padD));
float g = smoothstep(1.02, 1.3, h + (n1 - 0.5) * 0.3) * (1.0 - frontB) * (1.0 - pad * 0.85) * (1.0 - smoothstep(0.32, 0.55, slope));
col = mix(col, mix(grass, soil, smoothstep(0.55, 0.8, n2) * 0.75), g);
float rockMask = max(vMask.y, smoothstep(0.4, 0.62, slope + (n2 - 0.5) * 0.2) * smoothstep(0.6, 1.4, h));
col = mix(col, rockC, clamp(rockMask, 0.0, 1.0));
diffuseColor.rgb *= col;
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float lsCamD = length(vWPos - cameraPosition);
if (lsCamD < 34.0) {
  // sand micro-relief: wind ripples + grain (world-space gradient → view space); fades out with distance
  vec2 q = vWPos.xz;
  float e = 0.03;
  // long, low wind ripples across the beach + fine grain
  vec2 rq = vec2(q.x * 1.8 + q.y * 0.6, q.y * 7.5 - q.x * 1.2);
  float r0 = lsNoise(rq) * 0.55 + lsNoise(q * 9.0) * 0.45;
  float rx = lsNoise(rq + vec2(e * 1.8, -e * 1.2)) * 0.55 + lsNoise((q + vec2(e, 0.0)) * 9.0) * 0.45;
  float rz = lsNoise(rq + vec2(e * 0.6, e * 7.5)) * 0.55 + lsNoise((q + vec2(0.0, e)) * 9.0) * 0.45;
  vec2 grad = vec2(rx - r0, rz - r0) / e;
  float sandAmt = (1.0 - g) * (1.0 - rockMask) * (1.0 - vMask.x);
  float k = 0.022 * sandAmt * mix(1.0, 0.5, wetMask) * (1.0 - smoothstep(22.0, 34.0, lsCamD));
  normal = normalize(normal - (viewMatrix * vec4(grad.x, 0.0, grad.y, 0.0)).xyz * k);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(0.97, 0.45, wetMask);
roughnessFactor = mix(roughnessFactor, 0.85, max(g, rockMask));`)
      .replace('#include <opaque_fragment>', `
float depthW = -vWPos.y;
if (depthW > 0.0) {
  vec3 Vw = normalize(cameraPosition - vWPos);
  float path = depthW * 0.6 / max(uSunDir.y, 0.25) + depthW / max(Vw.y, 0.09);
  vec3 T = exp(-uWaterAbsorb * path);
  float ca = lsCaustic(vWPos.xz, uTime);
  outgoingLight += diffuseColor.rgb * uSunColor * ca * uCaustic * exp(-depthW * 0.22) * smoothstep(0.0, 0.5, depthW) * max(uSunDir.y, 0.0);
  outgoingLight = outgoingLight * T + lsScatter(depthW) * (1.0 - T);
}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'ls-terrain';

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false; // the island is low; skipping it keeps the shadow pass cheap
  mesh.name = 'terrain';

  return { mesh, heightTex, extent: TERRAIN_EXTENT, heightAt, normalAt, reefAt, seaLevel: SEA_LEVEL };
}
