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
    let r = 1 + n * 0.42 - ridge * 0.12;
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
vec3 rc = mix(vec3(0.42, 0.38, 0.33), vec3(0.27, 0.25, 0.23), rn1) * (0.82 + 0.3 * rn2);
rc = mix(rc, vec3(0.5, 0.42, 0.32), smoothstep(0.55, 0.8, rn1) * 0.4);
float moss = smoothstep(0.35, 0.85, vRN.y + (rn1 - 0.5) * 0.7) * smoothstep(0.25, 0.7, vRW.y) * uMoss;
rc = mix(rc, mix(vec3(0.16, 0.22, 0.05), vec3(0.3, 0.33, 0.08), rn2), moss);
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

// Rock clusters: [x, z, count, size, spread]
const CLUSTERS = [
  [3.2, 33.4, 7, 1.1, 2.2],   // in front of the hut where beach meets water (pier starts here)
  [8.8, 34.6, 5, 1.0, 2.0],   // east of the pier, half in the water
  [12.5, 37.6, 3, 0.8, 1.6],  // offshore, in the shallows
  [-3.8, 34.2, 4, 0.75, 1.6], // beach toward the start point
  [-8.5, -6.0, 5, 1.6, 3.5],  // hill outcrop
  [6.0, -15.0, 3, 1.3, 2.5],
  [-20.0, 31.0, 3, 0.6, 1.2],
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
function karstGeometry(k) {
  const rand = mulberry32(k.seed);
  const RINGS = 48, SIDES = 72;
  const pos = [], hgt = [], idx = [];
  const o = k.seed * 3.1;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    for (let s = 0; s <= SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // profile: tall cliffs, a tidal notch at the base, a rounded green top
      let prof;
      if (t < 0.06) prof = 0.84 + t * 1.5;
      else if (t < 0.8) prof = 0.93 + 0.07 * Math.sin(t * 3.2);
      else prof = Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.8) / 0.2, 2))) * 0.95;
      const n1 = fbm3(v3, ca * 1.4 + o, t * 2.2, sa * 1.4, 4);
      const n2 = fbm3(v3, ca * 5 + o, t * 0.8, sa * 5, 2); // vertical fluting
      const r = k.r * prof * (1 + n1 * 0.5 + n2 * 0.12) * (0.9 + 0.2 * Math.sin(a * 2 + rand() * 0.01));
      const y = t * k.h * (1 + n1 * 0.12) - 6;
      pos.push(ca * r, y, sa * r);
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

function karstMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aH; varying float vH; varying vec3 vKW; varying vec3 vKN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvH = aH; vKW = (modelMatrix * vec4(transformed,1.0)).xyz; vKN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vH; varying vec3 vKW; varying vec3 vKN;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
float kn = lsFbm(vec2(vKW.x + vKW.z, vKW.y * 0.15) * 0.05);
float streak = lsNoise(vec2((vKW.x - vKW.z) * 0.12, vKW.y * 0.01));
vec3 lime = mix(vec3(0.34, 0.3, 0.26), vec3(0.5, 0.4, 0.3), kn);
lime = mix(lime, vec3(0.13, 0.13, 0.13), smoothstep(0.4, 0.8, streak) * 0.7);
float green = smoothstep(0.35, 0.7, vKN.y + kn * 0.4) + smoothstep(0.78, 0.9, vH);
green = clamp(green + smoothstep(0.6, 0.9, kn) * 0.5 * step(0.2, vH), 0.0, 1.0);
vec3 kc = mix(lime, mix(vec3(0.08, 0.14, 0.04), vec3(0.14, 0.2, 0.06), kn), green);
kc *= mix(0.55, 1.0, smoothstep(0.0, 0.05, vH));
diffuseColor.rgb *= kc;`);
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
    const a = rand() * Math.PI * 2, r = 30 + rand() * 12;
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
  let z0 = 26;
  while (z0 < 40 && heightAt(PIER.x, z0) > PIER.deckY - 0.12) z0 += 0.1;
  z0 -= 0.6;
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
  for (const [x, z, len, rot] of [[-9.5, 31.5, 2.6, 0.5], [-1.5, 32.6, 1.6, -0.9], [-13.5, 35.5, 1.2, 1.8]]) {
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

  // --- Karst islands on the horizon ---
  const kMat = karstMaterial();
  for (const k of KARSTS) {
    const mesh = new THREE.Mesh(karstGeometry(k), kMat);
    mesh.position.set(k.x, 0, k.z);
    mesh.rotation.y = k.seed;
    group.add(mesh);
    // a smaller companion stack
    const k2 = { ...k, h: k.h * 0.55, r: k.r * 0.4, seed: k.seed + 20 };
    const m2 = new THREE.Mesh(karstGeometry(k2), kMat);
    m2.position.set(k.x + k.r * 1.3, 0, k.z - k.r * 0.4);
    group.add(m2);
  }

  // --- Far-off boats (simple silhouettes) ---
  const farBoats = [];
  const farMat = new THREE.MeshStandardMaterial({ color: 0x3b2e24, roughness: 0.8 });
  for (const [x, z, yaw] of [[260, 520, 0.4], [520, 610, -0.3]]) {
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

