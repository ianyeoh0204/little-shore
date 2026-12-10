// Outside props: mossy boulders, the pier, the rowboat (bobs on getWaterHeight), driftwood,
// distant limestone karst islands and a couple of far-off boats.
import * as THREE from 'three';
import { makeValue3, fbm3, mulberry32, GLSL_NOISE } from './noise.js';
import { Kit } from './kit.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER, BOAT, KARSTS } from './layout.js';
import { getMaterials } from './materials.js';
import { woodTexture } from './textures.js';

const v3 = makeValue3(17);

// ---------- Rocks ----------
function rockGeometry(seed, detail = 4) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position;
  const o = seed * 13.7;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = fbm3(v3, x * 1.3 + o, y * 1.3, z * 1.3 - o, 5);
    const ridge = Math.abs(fbm3(v3, x * 3 + o, y * 3 + 2, z * 3, 3));
    let r = 1 + n * 0.28 - ridge * 0.05; // soft, rounded (stylised)
    let yy = y * r;
    if (yy < -0.35) yy = -0.35 + (yy + 0.35) * 0.3; // flattened bottom
    p.setXYZ(i, x * r, yy, z * r);
  }
  g.computeVertexNormals();
  return g;
}

function rockMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uMoss = shared.uMoss;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRW; varying vec3 vRN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz; vRN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRW; varying vec3 vRN;
uniform float uMoss;
${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
float rn1 = lsFbm(vRW.xz * 1.7 + vRW.y * 0.9);
float rn2 = lsNoise(vRW.xz * 9.0 + vRW.y * 6.0);
vec3 rc = mix(vec3(0.56, 0.48, 0.38), vec3(0.4, 0.34, 0.28), rn1) * (0.82 + 0.3 * rn2);
rc = mix(rc, vec3(0.5, 0.42, 0.32), smoothstep(0.55, 0.8, rn1) * 0.4);
float moss = smoothstep(0.3, 0.7, vRN.y + (rn1 - 0.5) * 0.5) * smoothstep(0.2, 0.6, vRW.y) * uMoss;
rc = mix(rc, mix(vec3(0.16, 0.3, 0.08), vec3(0.32, 0.46, 0.14), rn2 * 0.6 + 0.2), moss);
float wetBand = 1.0 - smoothstep(0.05, 0.45, vRW.y);
rc *= mix(1.0, 0.55, wetBand);
rc = mix(rc, vec3(0.1, 0.11, 0.06), (1.0 - smoothstep(-0.6, 0.0, vRW.y)) * 0.6);
diffuseColor.rgb *= rc;
float rockWet = wetBand;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, 0.35, rockWet);')
      .replace('#include <opaque_fragment>', `
float dW = -vRW.y;
if (dW > 0.0) {
  vec3 Vw = normalize(cameraPosition - vRW);
  float path = dW * 1.5 + dW / max(Vw.y, 0.09);
  vec3 T = exp(-uWaterAbsorb * path);
  outgoingLight = outgoingLight * T + mix(uScatterShallow, uScatterDeep, smoothstep(2.5, 14.0, dW)) * (1.0 - T);
}
#include <opaque_fragment>`)
      .replace('uniform float uMoss;', 'uniform float uMoss;\nuniform vec3 uWaterAbsorb, uScatterShallow, uScatterDeep;');
    Object.assign(shader.uniforms, { uWaterAbsorb: shared.uWaterAbsorb, uScatterShallow: shared.uScatterShallow, uScatterDeep: shared.uScatterDeep });
  };
  m.customProgramCacheKey = () => 'ls-rock';
  return m;
}

// Rock clusters: [x, z, count, size, spread] — mossy boulders where the beach meets the water by the
// pier (like the reference), a few on the west shore and on the green rise behind the hut.
const CLUSTERS = [
  [3.0, 14.6, 6, 1.05, 2.0],   // beside the pier start, where beach meets water
  [8.4, 15.2, 4, 0.9, 1.8],    // east of the pier, half in the water
  [11.0, 20.5, 3, 0.65, 1.3],  // offshore, in the shallows
  [-11.5, 7.5, 5, 1.0, 2.0],   // west shore
  [-14.0, -1.0, 3, 0.9, 1.6],
  [-5.5, -11.5, 3, 1.1, 2.0],  // on the rise behind the hut
  [19.5, 6.5, 2, 0.6, 1.0],    // tip of the east spit
];

// ---------- Boat hull ----------
function hullGeometry(L = 3.3, B = 1.25, Dp = 0.46) {
  const NU = 24, NV = 14;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= NU; i++) {
    const u = (i / NU) * 2 - 1; // -1 stern … +1 bow
    const half = (B / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.max(u, 0), 2)), 0.7) * (u < 0 ? 1 - 0.28 * u * u : 1);
    const depth = Dp * (1 - 0.35 * u * u);
    const sheer = 0.06 * u * u + 0.12 * Math.pow(Math.max(u, 0), 3);
    for (let j = 0; j <= NV; j++) {
      const th = (j / NV) * Math.PI - Math.PI / 2;
      const x = half * Math.sin(th);
      const c = Math.cos(th);
      const y = sheer - depth * Math.pow(c, 0.65);
      pos.push(x, y, u * (L / 2));
      uv.push(u * L, j / NV * 1.2);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, b = a + NV + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { g, L, B, Dp };
}

function makeBoat(M) {
  const boat = new THREE.Group();
  const hullTex = woodTexture({ key: 'boat', boards: 5, tone: [150, 112, 78], weather: 0.35, seed: 31 });
  const hullMat = new THREE.MeshStandardMaterial({ map: hullTex, roughness: 0.75, side: THREE.DoubleSide });
  const { g, L, B } = hullGeometry();
  const hull = new THREE.Mesh(g, hullMat);
  hull.castShadow = hull.receiveShadow = true;
  boat.add(hull);
  // gunwale rail along the sheer line
  const pts = [];
  const pa = g.attributes.position;
  const NV = 14;
  for (let i = 0; i <= 24; i++) pts.push(new THREE.Vector3(pa.getX(i * (NV + 1)), pa.getY(i * (NV + 1)) + 0.01, pa.getZ(i * (NV + 1))));
  for (let i = 24; i >= 0; i--) pts.push(new THREE.Vector3(pa.getX(i * (NV + 1) + NV), pa.getY(i * (NV + 1) + NV) + 0.01, pa.getZ(i * (NV + 1) + NV)));
  const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, 0.03, 6, true), M.trim);
  rail.castShadow = true;
  boat.add(rail);
  // transom
  const st = [];
  for (let j = 0; j <= NV; j++) st.push(new THREE.Vector2(pa.getX(j), pa.getY(j)));
  const transom = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(st)), hullMat);
  transom.position.z = -L / 2;
  boat.add(transom);
  // thwarts, oars
  const kit = new Kit();
  kit.uvScale.set('deck', 0.8);
  for (const z of [-0.75, 0.15, 0.85]) {
    const w = B * (z > 0.6 ? 0.66 : 0.86);
    kit.box([-w / 2, -0.12, z - 0.12], [w / 2, -0.09, z + 0.12], { all: 'deck' });
  }
  kit.box([-0.34, -0.38, -1.3], [0.34, -0.36, 1.0], { all: 'deck' });
  const parts = kit.build(M);
  boat.add(parts);
  for (const s of [-1, 1]) {
    const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.2, 8), M.trim);
    oar.rotation.x = Math.PI / 2;
    oar.rotation.z = s * 0.05;
    oar.position.set(s * 0.32, -0.06, 0.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.015, 0.5), M.trim);
    blade.position.set(s * 0.32, -0.06, 1.1);
    oar.castShadow = blade.castShadow = true;
    boat.add(oar, blade);
  }
  return boat;
}

// ---------- Karst islands ----------
// Each island is a cluster of tower "lobes": sheer, fluted limestone walls with horizontal strata and
// ledges, a tidal notch at the waterline, and a rounded, bumpy cap of jungle.
function karstLobe(r, h, seed) {
  const RINGS = 44, SIDES = 56;
  const pos = [], hgt = [], idx = [];
  const o = seed * 3.7;
  const strata = 5 + (seed % 4);
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    for (let s = 0; s <= SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // cross-section: irregular, with deep vertical fluting
      const n1 = fbm3(v3, ca * 1.1 + o, t * 1.4 + o * 0.3, sa * 1.1, 4);
      const flute = fbm3(v3, ca * 6 + o, t * 0.7, sa * 6, 2);
      // profile: notch at the waterline, sheer walls with stepped strata, a taper, a rounded cap
      let prof = 1 - 0.16 * t;
      if (t < 0.06) prof *= 0.8 + 0.2 * (t / 0.06);
      const band = (t * strata + n1 * 0.6) % 1;
      prof *= 1 + 0.045 * smoothstepJS(0.75, 0.95, band) - 0.02;
      // rounded cap: the radius closes smoothly while height keeps rising (no overhanging "mushroom")
      const cap = 0.8;
      let yN = t;
      if (t > cap) {
        const u = (t - cap) / (1 - cap);
        prof *= Math.sqrt(Math.max(0, 1 - u * u));
        yN = cap + (t - cap) * 0.6;
      }
      const rr = r * prof * (1 + n1 * 0.45 + flute * 0.05); // soft, rounded silhouettes (stylised)
      let y = yN * h - 6;
      if (t > cap) y += h * 0.02 * fbm3(v3, ca * 4 + o, 3.3, sa * 4, 3) * Math.min(1, (t - cap) * 10); // canopy bumps
      pos.push(ca * rr, y, sa * rr);
      hgt.push(t);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let s = 0; s < SIDES; s++) {
    const a = i * (SIDES + 1) + s, b = a + SIDES + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(hgt, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const smoothstepJS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// An island: a tall main tower with shoulders and a smaller stack beside it.
function karstIsland(k, mat) {
  const rand = mulberry32(k.seed);
  const g = new THREE.Group();
  const lobes = [{ x: 0, z: 0, r: k.r * 0.62, h: k.h }];
  const n = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = k.r * (0.45 + rand() * 0.45);
    lobes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: k.r * (0.32 + rand() * 0.25), h: k.h * (0.35 + rand() * 0.45) });
  }
  if (rand() < 0.8) { // a detached sea stack
    const a = rand() * Math.PI * 2;
    lobes.push({ x: Math.cos(a) * k.r * 1.6, z: Math.sin(a) * k.r * 1.6, r: k.r * 0.18, h: k.h * (0.3 + rand() * 0.25) });
  }
  lobes.forEach((l, i) => {
    const m = new THREE.Mesh(karstLobe(l.r, l.h, k.seed * 10 + i), mat);
    m.position.set(l.x, 0, l.z);
    m.rotation.y = rand() * Math.PI * 2;
    g.add(m);
  });
  g.position.set(k.x, 0, k.z);
  return g;
}

function karstMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aH; varying float vH; varying vec3 vKW; varying vec3 vKN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvH = aH; vKW = (modelMatrix * vec4(transformed,1.0)).xyz; vKN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vH; varying vec3 vKW; varying vec3 vKN;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
float kn = lsFbm(vec2(vKW.x + vKW.z, vKW.y * 0.4) * 0.02);
float streak = lsNoise(vec2((vKW.x - vKW.z) * 0.05, vKW.y * 0.006));
// soft stylised limestone: warm lilac-grey with a gentle peach wash (few, broad streaks)
vec3 lime = mix(vec3(0.52, 0.47, 0.46), vec3(0.62, 0.54, 0.48), kn);
lime = mix(lime, vec3(0.7, 0.55, 0.42), smoothstep(0.6, 0.85, streak) * 0.35);
lime = mix(lime, vec3(0.34, 0.33, 0.36), smoothstep(0.25, 0.05, streak) * 0.4);
// jungle: on the cap, on ledges, and clinging in patches
float ledge = smoothstep(0.45, 0.75, vKN.y + kn * 0.3);
float cap = smoothstep(0.6, 0.76, vH + kn * 0.12);
float cling = smoothstep(0.6, 0.8, lsFbm(vKW.xy * 0.012 + vKW.zy * 0.012)) * step(0.15, vH) * 0.7;
float green = clamp(max(max(ledge * 0.6, cap), cling), 0.0, 1.0);
vec3 jungle = mix(vec3(0.1, 0.28, 0.1), vec3(0.22, 0.44, 0.14), lsNoise(vKW.xz * 0.08 + vKW.y * 0.05));
vec3 kc = mix(lime, jungle, green);
// wet, dark base at the waterline
kc *= mix(0.55, 1.0, smoothstep(0.0, 0.06, vH));
diffuseColor.rgb *= kc;`)
      // aerial perspective: distant karsts fade into the sea haze as soft layered silhouettes
      .replace('#include <fog_fragment>', `#include <fog_fragment>
#ifdef USE_FOG
{
  float kd = length(vKW.xz - cameraPosition.xz);
  float haze = smoothstep(500.0, 2800.0, kd) * 0.72;
  // the haze is thicker low down (sea mist at the karsts' feet)
  haze = min(0.92, haze + (1.0 - smoothstep(0.0, 60.0, vKW.y)) * 0.2);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 1.05, haze);
}
#endif`);
  };
  m.customProgramCacheKey = () => 'ls-karst';
  return m;
}

export function createProps(shared, collision, heightAt, getWaterHeight) {
  const M = getMaterials();
  const group = new THREE.Group();
  group.name = 'props';

  // --- Rocks ---
  const rockMat = rockMaterial(shared);
  const rockGeos = [0, 1, 2, 3, 4, 5].map((s) => rockGeometry(s + 1));
  const rand = mulberry32(2024);
  for (const [cx, cz, count, size, spread] of CLUSTERS) {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2, r = i === 0 ? 0 : spread * (0.4 + rand() * 0.6);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (Math.abs(x - PIER.x) < 1.1 && z > PIER.z0 + 0.5) continue; // keep the pier line clear
      const s = size * (i === 0 ? 1 : 0.35 + rand() * 0.6);
      const sx = s * (0.9 + rand() * 0.5), sy = s * (0.55 + rand() * 0.35), sz = s * (0.8 + rand() * 0.5);
      const rock = new THREE.Mesh(rockGeos[Math.floor(rand() * rockGeos.length)], rockMat);
      const y = heightAt(x, z) + sy * 0.05;
      rock.position.set(x, y, z);
      rock.scale.set(sx, sy, sz);
      rock.rotation.y = rand() * Math.PI * 2;
      rock.castShadow = rock.receiveShadow = true;
      group.add(rock);
      collision.addCircle({ x, z, r: Math.min(sx, sz) * 0.85, bottom: y - sy, top: y + sy * 0.9 });
    }
  }
  // scattered small stones on the beach
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2, r = 12 + rand() * 9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < -0.6 || h > 1.4) continue;
    const s = 0.08 + rand() * 0.2;
    const rock = new THREE.Mesh(rockGeos[i % rockGeos.length], rockMat);
    rock.position.set(x, h, z);
    rock.scale.set(s * 1.3, s * 0.7, s);
    rock.rotation.y = rand() * 6;
    rock.castShadow = rock.receiveShadow = true;
    group.add(rock);
  }

  // --- Pier: starts where the sand drops below the deck ---
  // start on the beach a few metres before the waterline (like the reference), reach well out into the water
  let z0 = 4;
  while (z0 < 24 && heightAt(PIER.x, z0) > PIER.deckY - 0.28) z0 += 0.1;
  z0 -= 0.3;
  const z1 = z0 + (PIER.z1 - PIER.z0);
  PIER.z0 = z0; PIER.z1 = z1;
  const kit = new Kit();
  kit.uvScale.set('deck', 1.1);
  kit.uvScale.set('post', 0.9);
  kit.uvRotate.add('post');
  const hw = PIER.width / 2, top = PIER.deckY;
  const prand = mulberry32(77);
  for (let z = z0; z < z1 - 0.05; z += 0.165) {
    const jitter = (prand() - 0.5) * 0.04;
    const len = hw + 0.06 + (prand() - 0.5) * 0.06;
    kit.box([PIER.x - len, top - 0.04, z], [PIER.x + len + jitter, top, z + 0.15], { all: 'deck' });
  }
  for (const sx of [-hw + 0.12, hw - 0.12]) kit.box([PIER.x + sx - 0.06, top - 0.24, z0], [PIER.x + sx + 0.06, top - 0.04, z1], { all: 'post' });
  const postZs = [];
  for (let z = z0 + 0.3; z <= z1 - 0.1; z += 2.1) postZs.push(z);
  postZs.push(z1 - 0.1);
  postZs.forEach((pz, i) => {
    for (const sx of [-hw - 0.02, hw + 0.02]) {
      const bed = heightAt(PIER.x + sx, pz);
      const tall = i === postZs.length - 1 || i === 0 ? 0.85 : 0.0;
      const r = 0.08 + prand() * 0.015;
      const len = top + tall - (bed - 0.4);
      const post = new THREE.CylinderGeometry(r * 0.9, r, len, 10);
      kit.geometry('post', post, new THREE.Matrix4().makeTranslation(PIER.x + sx, bed - 0.4 + len / 2, pz), { planar: true });
      if (tall) collision.addCircle({ x: PIER.x + sx, z: pz, r: 0.12, bottom: top, top: top + tall });
    }
    // cross beam under the deck
    kit.box([PIER.x - hw - 0.1, top - 0.34, pz - 0.05], [PIER.x + hw + 0.1, top - 0.22, pz + 0.05], { all: 'post' });
    // diagonal brace
    const bedC = heightAt(PIER.x, pz);
    if (top - bedC > 0.8) {
      const hgt = top - 0.34 - Math.max(bedC, -1.2);
      const ang = Math.atan2(hgt, PIER.width);
      const m = new THREE.Matrix4().makeRotationZ(ang).setPosition(PIER.x, top - 0.34 - hgt / 2, pz + 0.07);
      kit.box([-Math.hypot(hgt, PIER.width) / 2, -0.04, -0.025], [Math.hypot(hgt, PIER.width) / 2, 0.04, 0.025], { all: 'post' }, m);
    }
  });
  const pier = kit.build(M);
  pier.name = 'pier';
  group.add(pier);
  collision.addPlatform({ minX: PIER.x - hw - 0.08, maxX: PIER.x + hw + 0.08, minZ: z0, maxZ: z1, top, bottom: -10 });

  // --- Boat ---
  const boat = makeBoat(M);
  BOAT.x = PIER.x + 1.7;
  BOAT.z = z1 - 1.9;
  boat.position.set(BOAT.x, 0, BOAT.z);
  boat.rotation.y = BOAT.yaw;
  group.add(boat);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5), M.rope);
  group.add(rope);
  const ropeA = new THREE.Vector3(PIER.x + hw + 0.02, top + 0.7, z1 - 0.1);

  // --- Driftwood ---
  const driftTex = woodTexture({ key: 'drift', boards: 3, tone: [150, 140, 126], weather: 0.7, seed: 41, gap: 0.0 });
  const drift = new THREE.MeshStandardMaterial({ map: driftTex, bumpMap: driftTex, bumpScale: 2, roughness: 0.95 });
  for (const [x, z, len, rot] of [[-6.5, 9.5, 2.4, 0.5], [0.8, 11.2, 1.5, -0.9], [-9.0, 11.5, 1.2, 1.8]]) {
    const g = new THREE.CylinderGeometry(0.07, 0.11, len, 10, 12);
    const p = g.attributes.position;
    const uvA = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i) / (len / 2);
      const taper = 1 - Math.pow(Math.abs(yy), 8) * 0.3;
      p.setX(i, p.getX(i) * taper + Math.sin(p.getY(i) * 1.7) * 0.06);
      p.setZ(i, p.getZ(i) * taper * (0.8 + 0.2 * Math.sin(p.getY(i) * 3.1)));
      uvA.setXY(i, uvA.getY(i) * len * 0.8, uvA.getX(i) * 0.6);
    }
    g.computeVertexNormals();
    const log = new THREE.Mesh(g, drift);
    log.rotation.set(0, rot, Math.PI / 2 - 0.04);
    log.position.set(x, heightAt(x, z) + 0.05, z);
    log.castShadow = log.receiveShadow = true;
    group.add(log);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.6, 6), drift);
    br.position.set(x + Math.cos(rot) * 0.3, heightAt(x, z) + 0.2, z - Math.sin(rot) * 0.3);
    br.rotation.set(0.5, rot, 0.9);
    br.castShadow = true;
    group.add(br);
  }

  // --- Shells and little starfish along the beach (instanced, two meshes) ---
  {
    const shellGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    { // ribbed scallop: radial ridges
      const P = shellGeo.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i), y = P.getY(i);
        const a = Math.atan2(z, x);
        const k = 1 + 0.08 * Math.abs(Math.sin(a * 6)) * (1 - y);
        P.setXYZ(i, x * k, y * 0.45, z * k * (z > 0 ? 1.0 : 0.85));
      }
      shellGeo.computeVertexNormals();
    }
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.4 : 1; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.15, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    const shellMat = new THREE.MeshStandardMaterial({ roughness: 0.45 });
    const N = 140, NS = 14;
    const shells = new THREE.InstancedMesh(shellGeo, shellMat, N);
    const stars = new THREE.InstancedMesh(starGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), NS);
    const srand = mulberry32(4242);
    const cols = [0xf6e6d2, 0xf4cdb8, 0xfbefe2, 0xe9b89c, 0xf2d6c0, 0xd9a3a0];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    let n = 0, ns = 0, tries = 0;
    while ((n < N || ns < NS) && tries++ < 20000) {
      const a = srand() * Math.PI * 2, r = 11 + srand() * 12;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < -0.05 || h > 0.9) continue; // the tide line and lower beach
      if (Math.abs(x - PIER.x) < 1.2 && z > PIER.z0 - 1) continue;
      if (n < N) {
        const sz = 0.025 + srand() * 0.035;
        e.set((srand() - 0.5) * 0.3, srand() * 6.28, (srand() - 0.5) * 0.3);
        m4.compose(pv.set(x, h - 0.003, z), q.setFromEuler(e), sv.set(sz, sz, sz * 1.1));
        shells.setMatrixAt(n, m4);
        shells.setColorAt(n, new THREE.Color(cols[Math.floor(srand() * cols.length)]));
        n++;
      } else {
        const sz = 0.05 + srand() * 0.03;
        e.set(0, srand() * 6.28, 0);
        m4.compose(pv.set(x, h + 0.005, z), q.setFromEuler(e), sv.set(sz, sz, sz));
        stars.setMatrixAt(ns, m4);
        stars.setColorAt(ns, new THREE.Color([0xf08a5a, 0xe86a5a, 0xf4b060][ns % 3]));
        ns++;
      }
    }
    shells.count = n; stars.count = ns;
    shells.computeBoundingSphere(); stars.computeBoundingSphere();
    shells.receiveShadow = stars.receiveShadow = true;
    group.add(shells, stars);
  }

  // --- Karst islands on the horizon ---
  const kMat = karstMaterial();
  for (const k of KARSTS) group.add(karstIsland(k, kMat));

  // --- Far-off boats (simple silhouettes) ---
  const farBoats = [];
  const farMat = new THREE.MeshStandardMaterial({ color: 0x3b2e24, roughness: 0.8 });
  for (const [x, z, yaw] of [[150, 330, 0.4], [420, 300, -0.3]]) {
    const b = new THREE.Group();
    const { g } = hullGeometry(9, 1.2, 0.6);
    const h = new THREE.Mesh(g, farMat);
    b.add(h);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 2.5), farMat);
    roof.position.set(0, 0.6, -1.5);
    b.add(roof);
    b.position.set(x, 0, z);
    b.rotation.y = yaw;
    group.add(b);
    farBoats.push(b);
  }

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function update(t) {
    // Boat: float on the water, pitch/roll from four samples, plus a gentle idle rock.
    const yaw = BOAT.yaw + 0.05 * Math.sin(t * 0.13);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const fx = s * 1.4, fz = c * 1.4, sx = c * 0.55, sz = -s * 0.55;
    const hb = getWaterHeight(BOAT.x + fx, BOAT.z + fz), hs = getWaterHeight(BOAT.x - fx, BOAT.z - fz);
    const hl = getWaterHeight(BOAT.x - sx, BOAT.z - sz), hr = getWaterHeight(BOAT.x + sx, BOAT.z + sz);
    const h0 = (hb + hs + hl + hr) / 4;
    boat.position.y = h0 + 0.17 + 0.015 * Math.sin(t * 1.1);
    boat.rotation.set(Math.atan2(hs - hb, 2.8) + 0.012 * Math.sin(t * 0.9), yaw, Math.atan2(hl - hr, 1.1) + 0.02 * Math.sin(t * 0.7 + 1));
    boat.rotation.order = 'YXZ';
    // mooring rope: pier post → bow
    tmpB.set(0, 0.05, 1.5).applyEuler(boat.rotation).add(boat.position);
    tmpA.copy(ropeA);
    rope.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
    rope.scale.set(1, tmpA.distanceTo(tmpB), 1);
    rope.quaternion.setFromUnitVectors(up, tmpB.sub(tmpA).normalize());
    for (const [i, b] of farBoats.entries()) {
      b.position.y = getWaterHeight(b.position.x, b.position.z) * 0.5 + 0.2;
      b.rotation.z = 0.03 * Math.sin(t * 0.8 + i);
    }
  }

  return { group, update, pier, boat };
}

