// Coconut palms (curved trunks, frond cards with canvas leaf alpha, wind sway incl. shadows)
// and low tropical bushes. Stage 4 deepens this (ages, jungle, beach plants).
import * as THREE from 'three';
import { frondTexture, barkTexture, leafTexture } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { HUT, PIER, DECOR, DECOR_CLEAR } from './layout.js';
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
    const tier = f % 4;
    const el = [0.85, 0.45, 0.12, -0.2][tier] + (rand() - 0.5) * 0.22;
    const L = size * (0.85 + rand() * 0.3) * (tier === 0 ? 0.7 : 1);
    const droop = (0.6 + rand() * 0.5) * (tier >= 2 ? 1.35 : 1);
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
  [DECOR.hammockPalm.x - HUT.x, DECOR.hammockPalm.z - HUT.z, DECOR.hammockPalm.h], // the hammock's second palm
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

  const palms = []; // { x, y, z, h, curve } — decorations hang things on them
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
    const crown = new THREE.Mesh(crownGeometry(crownP, rand, 26 + Math.floor(rand() * 6), 3.5 + rand() * 0.8), frond);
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
    palms.push({ x, y, z, h, curve });
    collision.addCircle({ x, z, r: 0.26, bottom: y, top: y + h });
  });

  // Tropical bushes: clumps of real leaf shapes (elephant ears, arching fountain leaves, round shrubs
  // with coral flowers), merged into one mesh per leaf kind; tips sway in the wind on the GPU.
  const leafKinds = {
    heart: leafTexture('heart', [34, 96, 50], [118, 178, 86]),
    long: leafTexture('long', [30, 92, 54], [132, 186, 92]),
    round: leafTexture('round', [38, 104, 58], [110, 170, 84]),
  };
  const bushMats = {};
  for (const [k, tex] of Object.entries(leafKinds)) {
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.uTime; sh.uniforms.uWind = shared.uWind; sh.uniforms.uWindDir = shared.uWindDir;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nuniform vec2 uWindDir;\nattribute float aTip;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float ph = dot(position.xz, vec2(0.37, 0.23));
  float gust = 0.55 + 0.45 * sin(uTime * 0.55 - dot(position.xz, uWindDir) * 0.3);
  float k = aTip * aTip * uWind;
  transformed.xz += uWindDir * k * 0.06 * gust * (1.0 + 0.5 * sin(uTime * 2.2 + ph * 3.0));
  transformed.y += k * 0.025 * sin(uTime * 3.1 + ph * 5.0);
}`);
      patchFoliage(sh, shared, 0.6);
    };
    m.customProgramCacheKey = () => 'ls-bush-' + k;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
    bushMats[k] = { m, depth, geos: [] };
  }
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, vertexColors: true });
  const flowerGeos = [];
  // leaf card: base at the origin, tip at +y; arched and cupped; carries aTip (0 base … 1 tip)
  function leafGeo(len, wid, arch, tint) {
    const g = new THREE.PlaneGeometry(1, 1, 2, 4).translate(0, 0.5, 0);
    const P = g.attributes.position;
    const tip = new Float32Array(P.count), col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i);
      P.setXYZ(i, x * wid, y * len, (-arch * y * y + 0.15 * x * x) * len);
      tip[i] = y;
      const k = 0.75 + 0.25 * y;
      col[i * 3] = tint[0] * k; col[i * 3 + 1] = tint[1] * k; col[i * 3 + 2] = tint[2] * k;
    }
    g.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const tmp = new THREE.Object3D();
  function placeLeaf(kind, x, y, z, yaw, tilt, len, wid, arch, tint) {
    tmp.position.set(x, y, z);
    tmp.rotation.set(tilt, yaw, 0, 'YXZ');
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    const g = leafGeo(len, wid, arch, tint);
    g.applyMatrix4(tmp.matrix);
    bushMats[kind].geos.push(g);
  }
  const rand = mulberry32(555);
  const avoid = (x, z) => {
    // keep paths clear: hut + porch + steps, the beach in front, the pier approach
    if (x > HUT.x - HUT.w / 2 - 0.8 && x < HUT.x + HUT.w / 2 + 0.8 && z > HUT.z - HUT.d / 2 - 0.8 && z < HUT.z + HUT.d / 2 + HUT.porchDepth + 1.5) return true;
    if (z > HUT.z + HUT.d / 2 + 1 && x > -4 && x < PIER.x + 3) return true;
    for (const [cx, cz, r] of DECOR_CLEAR) if (Math.hypot(x - cx, z - cz) < r + 0.6) return true;
    return false;
  };
  const spots = [];
  // clumps at the hut's sides and back (like the reference)
  for (const [dx, dz, sz] of [[-4.2, 3.8, 1.5], [-4.6, 0.0, 1.9], [4.3, 4.2, 1.3], [4.4, 0.2, 1.8], [-2.6, -3.8, 2.0], [1.2, -4.0, 1.8], [-6.8, 5.8, 1.3], [7.4, 4.0, 1.2], [-4.4, -2.6, 1.7], [4.6, -2.8, 1.9], [-5.6, 2.0, 1.2], [5.8, 1.8, 1.1], [3.2, -5.0, 2.2], [-1.0, -5.4, 1.9]]) spots.push([HUT.x + dx, HUT.z + dz, sz, true]);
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
  const bushSpots = [];
  const tints = [[1, 1, 1], [0.92, 1.02, 0.9], [1.06, 1.04, 0.86], [0.86, 0.96, 0.98]];
  const tint0 = (r) => tints[Math.floor(r() * tints.length)];
  for (const [x, z, sz, nearHut] of spots) {
    if (DECOR_CLEAR.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + 0.5)) continue;
    const y = heightAt(x, z) - 0.05;
    let type = rand();
    if (nearHut && sz > 1.6 && rand() < 0.5) {
      // banana plant: a soft trunk with big paddle leaves arching out from the top
      const th = 1.2 + rand() * 0.8;
      const stem = new THREE.CylinderGeometry(0.07, 0.11, th, 8).translate(x, y + th / 2, z);
      const sc = new Float32Array(stem.attributes.position.count * 3).fill(0);
      for (let i = 0; i < sc.length; i += 3) { sc[i] = 0.42; sc[i + 1] = 0.5; sc[i + 2] = 0.26; }
      stem.setAttribute('color', new THREE.BufferAttribute(sc, 3));
      flowerGeos.push(stem.toNonIndexed());
      for (let k = 0; k < 8; k++) {
        const yaw = (k / 8) * Math.PI * 2 + rand() * 0.5;
        const len = 1.1 + rand() * 0.6;
        placeLeaf('long', x, y + th - 0.05, z, yaw, 0.5 + rand() * 0.6, len, len * 0.42, 0.5, tint0(rand));
      }
      type = 0.2; // plus a skirt of elephant ears below
    }
    const tint = tint0(rand);
    if (type < 0.4) {
      // elephant ears: big heart leaves on long stems, facing up and out
      const n = 7 + Math.floor(sz * 5);
      for (let k = 0; k < n; k++) {
        const yaw = rand() * Math.PI * 2, r = rand() * 0.25 * sz;
        const len = (0.45 + rand() * 0.35) * sz, wid = len * 0.8;
        const h = (0.2 + rand() * 0.6) * sz;
        placeLeaf('heart', x + Math.cos(yaw) * r, y + h, z + Math.sin(yaw) * r, yaw, 0.8 + rand() * 0.5, len, wid, 0.25, tint);
      }
    } else if (type < 0.58 && !nearHut) {
      // fountain of long arching leaves
      const n = 14 + Math.floor(sz * 10);
      for (let k = 0; k < n; k++) {
        const yaw = (k / n) * Math.PI * 2 + rand() * 0.4;
        const len = (0.55 + rand() * 0.5) * sz;
        placeLeaf('long', x + (rand() - 0.5) * 0.15, y + 0.05, z + (rand() - 0.5) * 0.15, yaw, 0.9 + rand() * 0.55, len, len * 0.5, 0.9, tint);
      }
    } else {
      // round shrub: an irregular cluster of leafy lobes (varied sizes, gaps between them) with
      // coral blossoms on the outer, sunlit side
      const R = 0.55 * sz;
      const nLobes = 3 + Math.floor(rand() * 3);
      const lobes = [];
      for (let l = 0; l < nLobes; l++) {
        const a = rand() * Math.PI * 2, d = l === 0 ? 0 : R * (0.35 + rand() * 0.4);
        const r = R * (l === 0 ? 0.7 + rand() * 0.15 : 0.4 + rand() * 0.3);
        lobes.push([x + Math.cos(a) * d, y + 0.12 + r * 0.75 + (l === 0 ? R * 0.15 : rand() * R * 0.35), z + Math.sin(a) * d, r]);
      }
      const area = lobes.reduce((s2, L2) => s2 + L2[3] * L2[3], 0);
      const total = 46 + Math.floor(sz * 34);
      for (const [lx, ly, lz, r] of lobes) {
        const n = Math.max(8, Math.round((total * r * r) / area));
        for (let k = 0; k < n; k++) {
          const u = rand(), th = rand() * Math.PI * 2;
          const el = Math.acos(1 - u * 1.35);
          const rr = r * (0.9 + rand() * 0.22);
          const px = lx + Math.sin(el) * Math.cos(th) * rr, pz = lz + Math.sin(el) * Math.sin(th) * rr, py = ly + Math.cos(el) * rr * 0.82;
          if (py < y + 0.04) continue;
          placeLeaf('round', px, py, pz, th + Math.PI / 2 + (rand() - 0.5), el * 0.8 + rand() * 0.6, 0.2 + rand() * 0.12, 0.17 + rand() * 0.04, 0.2, tint);
        }
      }
      const fc = [new THREE.Color(0.96, 0.38, 0.36), new THREE.Color(1.0, 0.6, 0.62), new THREE.Color(1.0, 0.85, 0.45)][Math.floor(rand() * 3)];
      for (let k = 0; k < 7 + sz * 6; k++) {
        const [lx, ly, lz, r] = lobes[Math.floor(rand() * lobes.length)];
        const th = rand() * Math.PI * 2, el = rand() * 1.25;
        const g = new THREE.IcosahedronGeometry(0.05, 0).scale(1, 0.55, 1);
        g.translate(lx + Math.sin(el) * Math.cos(th) * r * 1.03, ly + Math.cos(el) * r * 0.84, lz + Math.sin(el) * Math.sin(th) * r * 1.03);
        const col = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < col.length; i += 3) { col[i] = fc.r; col[i + 1] = fc.g; col[i + 2] = fc.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        flowerGeos.push(g);
      }
    }
    bushSpots.push(new THREE.Vector3(x, y + 0.6 * sz, z));
    // (the soft leafy clumps right by the hut only block at their core, leaving a path around the walls)
    if (sz > 1.1) collision.addCircle({ x, z, r: sz * (nearHut ? 0.25 : 0.45), bottom: y, top: y + sz });
  }
  for (const { m, depth, geos } of Object.values(bushMats)) {
    if (!geos.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (flowerGeos.length) {
    const fm = new THREE.Mesh(mergeGeometries(flowerGeos.map((g) => (g.index ? g.toNonIndexed() : g))), flowerMat);
    fm.castShadow = true;
    group.add(fm);
  }

  return { group, bushSpots, palms };

}
