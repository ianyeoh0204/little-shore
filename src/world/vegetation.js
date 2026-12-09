// Coconut palms (curved trunks, frond cards with canvas leaf alpha, wind sway incl. shadows)
// and low tropical bushes. Stage 4 deepens this (ages, jungle, beach plants).
import * as THREE from 'three';
import { frondTexture, barkTexture, leafClusterTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { Kit } from './kit.js';
import { HUT, PIER } from './layout.js';
import { patchFoliage } from './materials.js';

// Wind sway in world space. Geometry is built in palm-local coordinates with the group at the trunk base.
// aSway: 0 at the ground … 1 at the crown (trunk bend); aTip: 0 at a frond's base … 1 at its tip (flutter).
function windPatch(shared, { strength = 1 } = {}) {
  return (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;
    shader.uniforms.uWindDir = shared.uWindDir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uWind;
uniform vec2 uWindDir;
attribute float aSway;
attribute float aTip;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 basePos = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
  float ph = dot(basePos.xz, vec2(0.131, 0.077));
  float gust = 0.6 + 0.4 * sin(uTime * 0.31 + ph * 0.5);
  float bend = aSway * aSway * uWind * ${(0.22 * strength).toFixed(3)} * gust;
  float osc = sin(uTime * 0.85 + ph) * 0.6 + sin(uTime * 1.7 + ph * 1.7) * 0.25 + 0.35;
  transformed.xz += uWindDir * bend * osc;
  float fl = aTip * aTip * uWind * gust;
  transformed.y += fl * 0.09 * sin(uTime * 2.6 + ph * 3.0 + aTip * 4.0);
  transformed.xz += uWindDir * fl * 0.12 * (0.6 + 0.4 * sin(uTime * 2.1 + ph * 2.0 + position.x));
}`);
  };
}

function swayMaterials(shared, mat, key, strength, foliage = false) {
  const wind = windPatch(shared, { strength });
  mat.onBeforeCompile = foliage ? (sh) => { wind(sh); patchFoliage(sh, shared, 0.7); } : wind;
  mat.customProgramCacheKey = () => key;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: mat.alphaTest });
  depth.onBeforeCompile = windPatch(shared, { strength });
  depth.customProgramCacheKey = () => key + '-depth';
  return depth;
}

function trunkGeometry(curve, rBase, rTop, rings = 28, sides = 12) {
  const frames = curve.computeFrenetFrames(rings, false);
  const pos = [], nor = [], uv = [], sway = [], tip = [], idx = [];
  const len = curve.getLength();
  const top = curve.getPoint(1).y;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const c = curve.getPointAt(t);
    const flare = 1 + 0.45 * Math.exp(-t * 18);
    const r = (rBase + (rTop - rBase) * t) * flare * (1 + 0.04 * Math.sin(t * 60));
    const N = frames.normals[i], B = frames.binormals[i];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const nx = Math.cos(a) * N.x + Math.sin(a) * B.x, ny = Math.cos(a) * N.y + Math.sin(a) * B.y, nz = Math.cos(a) * N.z + Math.sin(a) * B.z;
      pos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r);
      nor.push(nx, ny, nz);
      uv.push(s / sides, (t * len) / 1.6);
      sway.push(c.y / top);
      tip.push(0);
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
    const a = i * (sides + 1) + s, b = a + sides + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b); // outward-facing winding
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  g.setIndex(idx);
  return g;
}

// Fronds: drooping V-folded strips radiating from the crown.
function crownGeometry(crown, rand, count, size) {
  const pos = [], nor = [], uv = [], sway = [], tip = [], idx = [];
  const SEG = 14;
  for (let f = 0; f < count; f++) {
    const az = (f / count) * Math.PI * 2 + rand() * 0.4;
    const tier = f % 3;
    const el = [0.75, 0.32, -0.08][tier] + (rand() - 0.5) * 0.25;
    const L = size * (0.85 + rand() * 0.3) * (tier === 0 ? 0.8 : 1);
    const droop = (0.55 + rand() * 0.5) * (tier === 2 ? 1.3 : 1);
    const hd = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const side = new THREE.Vector3(-hd.z, 0, hd.x);
    const width = L * 0.34;
    const fold = 0.32 + rand() * 0.15;
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, s = t * L;
      const cx = crown.x + hd.x * s * Math.cos(el);
      const cz = crown.z + hd.z * s * Math.cos(el);
      const cy = crown.y + s * Math.sin(el) - droop * (s * s) / L;
      // tangent for normal
      const dy = Math.sin(el) - (2 * droop * s) / L;
      const tan = new THREE.Vector3(hd.x * Math.cos(el), dy, hd.z * Math.cos(el)).normalize();
      const w = width * Math.min(1, t * 6) * (1 - 0.25 * t);
      for (let k = -1; k <= 1; k++) {
        const lift = Math.abs(k) * w * fold;
        pos.push(cx + side.x * k * w, cy + lift, cz + side.z * k * w);
        const up = new THREE.Vector3().crossVectors(side, tan).normalize();
        if (up.y < 0) up.negate();
        const n = up.clone().addScaledVector(side, -k * fold * 0.8).normalize();
        nor.push(n.x, n.y, n.z);
        uv.push((k + 1) / 2, 1 - t);
        sway.push(1);
        tip.push(t);
      }
    }
    for (let i = 0; i < SEG; i++) for (let k = 0; k < 2; k++) {
      const a = base + i * 3 + k, b = a + 3;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  g.setIndex(idx);
  return g;
}

// 8 palms clustered around the hut (x, z, height), like the reference: tall ones behind, two leaning
// out over the beach, one on the east spit.
const PALMS = [ // hut-relative (dx, dz, height)
  [-5.0, 1.8, 9.4], [-5.6, -2.8, 10.6], [4.9, 2.6, 8.8], [5.4, -2.2, 10.2],
  [-1.8, -6.6, 11.2], [3.4, -7.2, 9.6], [-8.4, 7.2, 7.6], [11.5, 6.0, 8.2],
];

export function createVegetation(shared, collision, heightAt) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 });
  const barkDepth = swayMaterials(shared, bark, 'ls-palm-trunk', 1);
  const frond = new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 });
  const frondDepth = swayMaterials(shared, frond, 'ls-palm-frond', 1, true);
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5b5a2a, roughness: 0.6 });
  nutMat.onBeforeCompile = windPatch(shared);
  nutMat.customProgramCacheKey = () => 'ls-nut';

  PALMS.forEach(([dx, dz, h], i) => {
    const x = HUT.x + dx, z = HUT.z + dz;
    const rand = mulberry32(100 + i);
    const y = heightAt(x, z) - 0.15;
    // lean away from the island centre (toward the light/sea), more for beach palms
    const out = new THREE.Vector2(x - HUT.x, z - HUT.z).normalize();
    const leanAmt = h * (0.12 + rand() * 0.2) * (Math.hypot(x - HUT.x, z - HUT.z) > 7 ? 1.5 : 1);
    const lx = out.x * 0.7 + (rand() - 0.5) * 0.6, lz = out.y * 0.7 + (rand() - 0.5) * 0.6;
    const ll = Math.hypot(lx, lz);
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const bend = Math.pow(t, 1.7) * leanAmt;
      pts.push(new THREE.Vector3((lx / ll) * bend, t * h, (lz / ll) * bend + 0));
    }
    // a slight S-curve
    pts[2].x += (rand() - 0.5) * 0.25; pts[3].z += (rand() - 0.5) * 0.25;
    const curve = new THREE.CatmullRomCurve3(pts);
    const palm = new THREE.Group();
    palm.position.set(x, y, z);
    const trunk = new THREE.Mesh(trunkGeometry(curve, 0.2, 0.13), bark);
    trunk.customDepthMaterial = barkDepth;
    trunk.castShadow = trunk.receiveShadow = true;
    const crownP = curve.getPoint(1);
    const crown = new THREE.Mesh(crownGeometry(crownP, rand, 15 + Math.floor(rand() * 5), 3.6 + rand() * 0.8), frond);
    crown.customDepthMaterial = frondDepth;
    crown.castShadow = true;
    crown.receiveShadow = true;
    palm.add(trunk, crown);
    // coconuts
    const ng = new THREE.SphereGeometry(0.1, 10, 8);
    const sw = new Float32Array(ng.attributes.position.count).fill(1);
    ng.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
    ng.setAttribute('aTip', new THREE.BufferAttribute(new Float32Array(sw.length), 1));
    for (let k = 0; k < 5; k++) {
      const a = rand() * Math.PI * 2;
      const n = new THREE.Mesh(ng, nutMat);
      n.position.set(crownP.x + Math.cos(a) * 0.17, crownP.y - 0.25 - rand() * 0.15, crownP.z + Math.sin(a) * 0.17);
      n.castShadow = true;
      palm.add(n);
    }
    group.add(palm);
    collision.addCircle({ x, z, r: 0.26, bottom: y, top: y + h });
  });

  // Bushes: clusters of leaf cards, merged into one static mesh.
  const bushMat = new THREE.MeshStandardMaterial({ map: leafClusterTexture('bush', [96, 158, 58]), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  bushMat.onBeforeCompile = (sh) => patchFoliage(sh, shared, 0.5);
  bushMat.customProgramCacheKey = () => 'ls-bush';
  const kit = new Kit();
  const rand = mulberry32(555);
  const card = new THREE.PlaneGeometry(1, 1);
  const tmp = new THREE.Object3D();
  const avoid = (x, z) => {
    // keep paths clear: hut + porch + steps, the beach in front, the pier approach
    if (x > HUT.x - HUT.w / 2 - 0.8 && x < HUT.x + HUT.w / 2 + 0.8 && z > HUT.z - HUT.d / 2 - 0.8 && z < HUT.z + HUT.d / 2 + HUT.porchDepth + 1.5) return true;
    if (z > HUT.z + HUT.d / 2 + 1 && x > -4 && x < PIER.x + 3) return true;
    return false;
  };
  const spots = [];
  // ferny clumps at the hut's sides and back (like the reference)
  for (const [dx, dz, sz] of [[-4.2, 3.8, 1.0], [-4.6, 0.0, 1.3], [4.3, 4.2, 0.9], [4.4, 0.2, 1.2], [-2.6, -3.8, 1.5], [1.2, -4.0, 1.3], [-6.8, 5.8, 0.9], [7.4, 4.0, 0.8]]) spots.push([HUT.x + dx, HUT.z + dz, sz]);
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2, r = 3 + rand() * 13;
    const x = HUT.x + Math.cos(a) * r, z = HUT.z - 3 + Math.sin(a) * r * 0.8;
    const h = heightAt(x, z);
    if (h < 1.5 || avoid(x, z)) continue;
    spots.push([x, z, 0.9 + rand() * 1.3]);
  }
  // a denser green mass on the rise behind the hut
  for (let i = 0; i < 55; i++) {
    const x = -10 + rand() * 20, z = HUT.z - 12 + rand() * 7;
    const h = heightAt(x, z);
    if (h < 1.4 || avoid(x, z)) continue;
    spots.push([x, z, 1.5 + rand() * 1.6]);
  }
  for (const [x, z, s] of spots) {
    const y = heightAt(x, z);
    const n = 10 + Math.floor(s * 10);
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2, r = rand() * s * 0.6;
      tmp.position.set(x + Math.cos(a) * r, y + 0.2 + rand() * s * 0.8, z + Math.sin(a) * r);
      tmp.rotation.set((rand() - 0.5) * 1.4, rand() * Math.PI, (rand() - 0.5) * 0.9);
      tmp.scale.setScalar(s * (0.6 + rand() * 0.5));
      tmp.updateMatrix();
      kit.geometry('bush', card, tmp.matrix);
    }
    if (s > 1.1) collision.addCircle({ x, z, r: s * 0.45, bottom: y, top: y + s });
  }
  const bushes = kit.build({ bush: bushMat });
  group.add(bushes);

  return { group };
}
