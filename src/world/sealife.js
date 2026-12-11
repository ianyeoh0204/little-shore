// Life in and on the sea: tight schools of small, rounded tropical fish in the clear shallows (four colour
// sets; each school wanders and turns smoothly as one, its fish keep their slots in the formation, wiggle
// their tails on the GPU, and the school scatters away when you come close), a sea turtle gliding a slow loop
// round the pier, lush reef patches on the dark lagoon-floor patches (brain-coral domes, branching coral, sea
// fans, tube coral, anemones) swaying softly in the swell, soft sea-grass clumps, starfish and shells on the
// sand, dolphins that now and then leap far out, and a little sailboat crossing the horizon.
// Underwater things fade with depth like the seabed (same absorption as the rocks). Instanced, few draws,
// no shadows; instance counts follow QUALITY at runtime; the underwater life is skipped while you're inside.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER } from './layout.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';
import { toonify } from './toon.js';
import { QUALITY, onQualityChange } from './quality.js';
import { glowSprite } from './glow.js';
import { FISH_SPECIES, FISH_PATTERN_GLSL, fishGeometry, brainCoral, branchCoral, seaFan, tubeCoral, anemone, seaGrassClump, starfish, scallop } from './reef.js';

const v3 = makeValue3(91);
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}
function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Underwater look: absorption + scattering by depth below sea level (matches the seabed and rocks).
function underwater(mat, shared, { tail = false, clear = 1 } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, { uWaterAbsorb: shared.uWaterAbsorb, uScatterShallow: shared.uScatterShallow, uScatterDeep: shared.uScatterDeep, uTime: shared.uTime });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vUW;${tail ? '\nuniform float uTime;\nattribute float aTail;\nattribute vec2 aFish;\nvarying vec3 vFishL;\nvarying vec2 vFishK;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${tail ? `vFishL = position; vFishK = aFish;
#ifdef USE_INSTANCING
{ // a swimming wiggle: the body bends more toward the tail, a little side-to-side sway of the head
  float ph = float(gl_InstanceID) * 1.618 + instanceMatrix[3].x * 2.0;
  float sw = sin(uTime * 10.0 + ph - position.x * 5.5);
  transformed.z += sw * aTail * aTail * 0.14 + sin(uTime * 10.0 + ph + 1.4) * 0.012; }
#endif` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 uw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  uw = instanceMatrix * uw;
  #endif
  vUW = (modelMatrix * uw).xyz;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vUW;\nuniform vec3 uWaterAbsorb, uScatterShallow, uScatterDeep;${tail ? '\nvarying vec3 vFishL;\nvarying vec2 vFishK;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${tail ? FISH_PATTERN_GLSL : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${tail ? '\ntotalEmissiveRadiance += diffuseColor.rgb * 0.14; // bright little fish read through the water' : ''}`)
      .replace('#include <opaque_fragment>', `{
  float dW = -vUW.y;
  if (dW > 0.0) {
    vec3 Vw = normalize(cameraPosition - vUW);
    // (a little clearer than the seabed, so the life down there keeps its colour)
    float path = (dW * 1.2 + dW / max(Vw.y, 0.12)) * ${(0.5 * clear).toFixed(3)};
    vec3 T = exp(-uWaterAbsorb * vec3(0.3, 0.85, 0.85) * path); // stylised: warm colours survive a little longer
    outgoingLight = outgoingLight * T + mix(uScatterShallow, uScatterDeep, smoothstep(2.5, 14.0, dW)) * (1.0 - T);
  }
}
#include <opaque_fragment>`);
  };
  const prevKey = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => `${prevKey}|uw${tail ? 't' : ''}${clear}`;
  return mat;
}

// One material for the reef: vertex colour × instance colour, soft sway in the swell (aSway), both sides
// lit like the front (thin fans and ribbons), underwater absorption like the seabed. The brain-coral variant
// draws its meandering ridges per pixel from the local position.
function reefMaterial(shared, { brain = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nattribute float aSway;${brain ? '\nvarying vec3 vReefL;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${brain ? '\nvReefL = position;' : ''}
{ float ph = instanceMatrix[3].x * 1.31 + instanceMatrix[3].z * 0.77;
  transformed.x += (sin(uTime * 1.05 + ph + position.y * 3.0) * 0.07 + sin(uTime * 2.3 + ph * 2.0) * 0.012) * aSway;
  transformed.z += cos(uTime * 0.83 + ph * 1.3 + position.y * 2.0) * 0.05 * aSway; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n#endif');
    if (brain) sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vReefL;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ // labyrinth ridges: contour lines of a smooth warped field
  vec3 bp = vReefL * 15.0;
  float w = sin(bp.x * 1.3 + sin(bp.z * 1.1 + bp.y * 0.8) * 1.7) + sin(bp.z * 1.5 + sin(bp.x * 0.9 - bp.y * 1.3) * 1.6) + 0.6 * sin(bp.y * 2.1 + bp.x * 0.7);
  float r = abs(sin(w * 3.4));
  float aa = fwidth(r) + 1e-3;
  diffuseColor.rgb *= 0.5 + 0.62 * smoothstep(0.25 - aa, 0.55 + aa, r);
}`);
  };
  m.customProgramCacheKey = () => 'ls-reef' + (brain ? '-brain' : '');
  return toonify(underwater(m, shared, { clear: 0.7 }), { rim: 0 });
}

export function createSeaLife({ shared, heightAt, reefAt = () => 0, getWaterHeight, obstacles = [] }) {
  const group = new THREE.Group();
  group.name = 'sealife';
  const rand = mulberry32(31337);
  const depthAt = (x, z) => -heightAt(x, z); // water depth below sea level
  // reef, grass, starfish and shells: per-instance lists rebuilt from 8 m cells near you and in view
  // (distance + frustum LOD); fewer on Low
  const reefSets = [], cells = [], cellIndex = new Map(), CELL = 8;
  const underwaterMeshes = [];
  const nearPier = (x, z, m = 1.2) => Math.abs(x - PIER.x) < m && z > PIER.z0 - 1 && z < PIER.z1 + 1;

  // ================= Fish schools =================
  // small rounded fish (8–20 cm) in tight schools; one InstancedMesh per colour set
  const SCHOOLS = [
    { sp: 'clown', ax: PIER.x - 3.0, az: PIER.z0 + 7, r: 3.5, n: 14, size: [0.08, 0.11] },
    { sp: 'tang', ax: PIER.x + 3.2, az: PIER.z0 + 9, r: 5, n: 22, size: [0.13, 0.2] },
    { sp: 'yellow', ax: PIER.x - 2.6, az: PIER.z1 - 1, r: 5, n: 24, size: [0.1, 0.15] },
    { sp: 'reef', ax: PIER.x + 2, az: PIER.z1 + 3, r: 6, n: 16, size: [0.15, 0.2] },
    { sp: 'yellow', ax: -5, az: 18, r: 5, n: 22, size: [0.1, 0.14] },
    { sp: 'tang', ax: 13, az: 15, r: 6, n: 20, size: [0.13, 0.19] },
    { sp: 'clown', ax: PIER.x + 7, az: PIER.z0 + 11, r: 4, n: 12, size: [0.08, 0.11] },
    { sp: 'reef', ax: -9, az: 14, r: 5, n: 14, size: [0.15, 0.2] },
  ];
  const fishMat = toonify(underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }), shared, { tail: true, clear: 0.75 }), { rim: 0 });
  // boulders standing in the water (fish swim round them)
  const rocks = obstacles.filter((c) => depthAt(c.x, c.z) > -0.3);
  const inRock = (x, z, m = 0) => rocks.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + m);
  const okWater = (x, z) => { const d = depthAt(x, z); return d > 0.55 && d < 4.5 && !inRock(x, z, 0.9); };
  const pickTarget = (s) => {
    for (let k = 0; k < 30; k++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * s.r;
      const x = s.ax + Math.cos(a) * r, z = s.az + Math.sin(a) * r;
      if (okWater(x, z) && !(Math.abs(x - PIER.x) < 1.0 && z > PIER.z0 && z < PIER.z1 + 0.5)) return [x, z];
    }
    return [s.ax, s.az];
  };
  const fishes = [];
  const fishMeshes = {};
  for (const sp of FISH_SPECIES) {
    const mine = SCHOOLS.filter((s) => s.sp === sp);
    const total = mine.reduce((n, s) => n + s.n, 0);
    if (!total) continue;
    const im = new THREE.InstancedMesh(fishGeometry(sp), fishMat, total);
    im.frustumCulled = false;
    im.userData.total = total;
    fishMeshes[sp] = im;
    underwaterMeshes.push(im);
    group.add(im);
  }
  for (const s of SCHOOLS) {
    const [x, z] = pickTarget(s);
    Object.assign(s, { x, z, vx: 0, vz: 0, tx: x, tz: z, retarget: 0, scare: 0, heading: rand() * 6.28, y: -0.6 });
    const R = 0.16 + 0.055 * Math.sqrt(s.n);
    for (let i = 0; i < s.n; i++) {
      // slots in the school's own frame (a loose ellipsoid, longer along the swimming direction)
      const a = rand() * Math.PI * 2, r = R * Math.sqrt(rand());
      fishes.push({ s, rank: i, ox: Math.cos(a) * r * 1.4, oz: Math.sin(a) * r, oy: (rand() - 0.5) * 0.26, ph: rand() * 6.28,
        x: x + (rand() - 0.5) * 0.5, z: z + (rand() - 0.5) * 0.5, y: -0.6, vx: 0, vz: 0, yaw: s.heading, pitch: 0, bank: 0,
        size: s.size[0] + rand() * (s.size[1] - s.size[0]) });
    }
  }
  // instance order per species: rank-major, so a shorter instance count (Low) thins every school evenly
  for (const sp of Object.keys(fishMeshes)) {
    const list = fishes.filter((f) => f.s.sp === sp).sort((a, b) => a.rank / a.s.n - b.rank / b.s.n);
    list.forEach((f, i) => {
      f.im = fishMeshes[sp]; f.idx = i;
      f.im.setColorAt(i, new THREE.Color().setScalar(0.88 + rand() * 0.24));
    });
  }

  // ================= Sea turtle =================
  const turtle = new THREE.Group();
  const flippers = [];
  {
    const tm = toonify(underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), shared), { rim: 0 });
    const parts = [];
    // shell: a domed, patterned carapace
    const shell = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    { const p = shell.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * 0.42, y * 0.2, z * 0.34); const cell = Math.abs(Math.sin(x * 9) * Math.sin(z * 9 + 1.3)) < 0.12 ? 0.55 : 1; const c = new THREE.Color(0x7a8a3a).lerp(new THREE.Color(0xb8a050), 0.4 + 0.4 * y).multiplyScalar(cell); col.set([c.r, c.g, c.b], i * 3); } shell.setAttribute('color', new THREE.BufferAttribute(col, 3)); shell.computeVertexNormals(); }
    parts.push(shell);
    parts.push(colored(new THREE.SphereGeometry(1, 16, 8).scale(0.41, 0.06, 0.33).translate(0, -0.01, 0), 0xe8d8a0)); // plastron
    parts.push(colored(new THREE.SphereGeometry(1, 14, 10).scale(0.12, 0.08, 0.09).translate(0.47, 0.02, 0), 0x9aa860)); // head
    parts.push(colored(new THREE.SphereGeometry(0.014, 6, 4).translate(0.55, 0.05, 0.05), 0x101010));
    parts.push(colored(new THREE.SphereGeometry(0.014, 6, 4).translate(0.55, 0.05, -0.05), 0x101010));
    const body = new THREE.Mesh(mergeGeometries(parts.map((g) => { const y = g.index ? g.toNonIndexed() : g; if (y.attributes.uv) y.deleteAttribute('uv'); return y; })), tm);
    turtle.add(body);
    const flip = colored(new THREE.SphereGeometry(1, 12, 6).scale(0.26, 0.025, 0.09).translate(0.2, 0, 0), 0x8a9a50);
    for (const [x, z, s, front] of [[0.2, 0.28, 1, 1], [0.2, -0.28, 1, 1], [-0.27, 0.22, 0.55, 0], [-0.27, -0.22, 0.55, 0]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0, z);
      const m = new THREE.Mesh(flip, tm);
      m.scale.setScalar(s);
      m.rotation.y = z > 0 ? -1.1 - (front ? 0 : 0.9) : 1.1 + (front ? 0 : 0.9);
      pivot.add(m);
      turtle.add(pivot);
      flippers.push({ pivot, side: Math.sign(z), front });
    }
    turtle.scale.setScalar(1.35);
    group.add(turtle);
  }
  // a slow loop round the outer pier, over the sand
  const turtlePath = new THREE.CatmullRomCurve3([
    [PIER.x + 4, PIER.z0 + 4], [PIER.x + 7, PIER.z0 + 10], [PIER.x + 4, PIER.z1 + 4], [PIER.x - 2, PIER.z1 + 5],
    [PIER.x - 6, PIER.z0 + 9], [PIER.x - 3, PIER.z0 + 4],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)), true);
  const turtleLen = turtlePath.getLength();

  // ================= Reef patches, sea grass, starfish and shells on the lagoon floor =================
  {
    const reefMat = reefMaterial(shared), brainMat = reefMaterial(shared, { brain: true });
    const TYPES = [
      { geo: brainCoral(), mat: brainMat, h: 0.22, s: [0.9, 1.8], w: 0.24, cols: [0xffd36a, 0xf6e6c0, 0x84d8c4, 0xffb48c, 0xf3a8c8, 0xbfe07a] },
      { geo: branchCoral(11), h: 0.55, s: [0.85, 1.5], w: 0.24, cols: [0xb27ae8, 0xff8ab4, 0x48cbbd, 0xff8a5c, 0xffd25a, 0x8fb8ff] },
      { geo: seaFan(), h: 0.6, s: [0.7, 1.2], w: 0.12, cols: [0xa65ee0, 0xff6a6a, 0xffc84a, 0xff8ad0], fan: true },
      { geo: tubeCoral(12), h: 0.4, s: [0.9, 1.5], w: 0.16, cols: [0xffa040, 0xffd040, 0xc070e8, 0xff7a7a, 0x40c0d0] },
      { geo: anemone(13), h: 0.2, s: [1.0, 1.8], w: 0.24, cols: [0xff5fa8, 0xa070ff, 0x3fd8b0, 0xff8a50, 0xffcf3a] },
    ];
    const pickType = () => { let u = rand(); for (const T of TYPES) { if ((u -= T.w) <= 0) return T; } return TYPES[0]; };
    for (const T of TYPES) T.items = [];
    // patch centres: on the dark reef patches of the lagoon floor, plus a few right by the pier to look down on
    const cand = [];
    for (let x = -72; x <= 72; x += 1.6) for (let z = -62; z <= 84; z += 1.6) {
      const d = depthAt(x, z);
      if (d < 0.6 || d > 4.5 || nearPier(x, z, 1.6)) continue;
      if (reefAt(x, z) > 0.35) cand.push([x, z]);
    }
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    const centres = [[PIER.x - 3.2, PIER.z0 + 6.5], [PIER.x + 3.4, PIER.z0 + 10], [PIER.x - 2.9, PIER.z1 - 2.5], [PIER.x + 3.1, PIER.z1 + 1.2]].filter(([x, z]) => depthAt(x, z) > 0.55);
    for (const [x, z] of cand) {
      if (centres.length >= 34) break;
      const far = Math.hypot(x - 3, z - 8) > 42;
      if (far && rand() < 0.6) continue;
      if (centres.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 5.5)) continue;
      centres.push([x, z]);
    }
    for (const [cx, cz] of centres) {
      const n = 11 + Math.floor(rand() * 10);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, r = 2.0 * Math.sqrt(rand());
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const d = depthAt(x, z);
        if (d < 0.45 || d > 4.6 || nearPier(x, z, 1.1) || inRock(x, z, 0.25)) continue;
        const T = pickType();
        const sc = Math.min(T.s[0] + rand() * (T.s[1] - T.s[0]), (d - 0.12) / T.h);
        if (sc < 0.45) continue;
        T.items.push([M(x, heightAt(x, z) - 0.03, z, T.fan ? (rand() - 0.5) * 0.3 : (rand() - 0.5) * 0.15, rand() * 6.28, T.fan ? 0 : (rand() - 0.5) * 0.15, sc), T.cols[Math.floor(rand() * T.cols.length)]]);
      }
    }
    // soft sea-grass meadows near the shore (on the sand, off the reef)
    const GRASS = [seaGrassClump(21), seaGrassClump(22)].map((geo) => ({ geo, items: [] }));
    for (let patch = 0, tries = 0; patch < 46 && tries < 900; tries++) {
      const a = rand() * 6.28, r = 14 + rand() * 18;
      const px = Math.cos(a) * r, pz = Math.sin(a) * r + 4;
      const d0 = depthAt(px, pz);
      if (d0 < 0.45 || d0 > 2.2 || reefAt(px, pz) > 0.15 || nearPier(px, pz, 1.5)) continue;
      patch++;
      const n = 5 + Math.floor(rand() * 7);
      for (let i = 0; i < n; i++) {
        const x = px + (rand() - 0.5) * 2.6, z = pz + (rand() - 0.5) * 2.6;
        const d = depthAt(x, z);
        if (d < 0.35 || nearPier(x, z, 1.1) || inRock(x, z, 0.15)) continue;
        const sc = Math.min(0.8 + rand() * 0.6, (d - 0.08) / 0.75);
        if (sc < 0.35) continue;
        GRASS[i % 2].items.push([M(x, heightAt(x, z) - 0.02, z, 0, rand() * 6.28, 0, sc), new THREE.Color().setHSL(0.24 + rand() * 0.07, 0.5 + rand() * 0.15, 0.4 + rand() * 0.14)]);
      }
    }
    // starfish and shells on the sandy bottom (many near the pier and the beach, where you look down)
    const STAR = { geo: starfish(), items: [], cols: [0xff7a3a, 0xff4f4a, 0xb466e6, 0xffa0b8, 0xffb43a] };
    const SHELL = { geo: scallop(), items: [], cols: [0xfff2e4, 0xffd4c4, 0xffe6b4, 0xf2cadc, 0xffffff] };
    for (let k = 0, placed = 0; k < 3000 && placed < 150; k++) {
      const nearP = k % 2 === 0;
      const a = rand() * 6.28, r = nearP ? 2 + rand() * 10 : 14 + rand() * 16;
      const x = nearP ? PIER.x + Math.cos(a) * r : Math.cos(a) * r, z = nearP ? (PIER.z0 + PIER.z1) / 2 + Math.sin(a) * r : Math.sin(a) * r + 4;
      const d = depthAt(x, z);
      if (d < 0.2 || d > 3.2 || reefAt(x, z) > 0.3 || nearPier(x, z, 0.9) || inRock(x, z, 0.1)) continue;
      const T = placed % 5 < 2 ? STAR : SHELL;
      T.items.push([M(x, heightAt(x, z) - 0.008, z, (rand() - 0.5) * 0.2, rand() * 6.28, (rand() - 0.5) * 0.2, 0.8 + rand() * 0.6), T.cols[Math.floor(rand() * T.cols.length)]]);
      placed++;
    }
    for (const T of [...TYPES, ...GRASS, STAR, SHELL]) {
      if (!T.items.length) continue;
      const im = new THREE.InstancedMesh(T.geo, T.mat ?? reefMat, T.items.length);
      const items = T.items.map(([m, c]) => {
        const col = c instanceof THREE.Color ? c : new THREE.Color(c);
        const x = m.elements[12], z = m.elements[14];
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        if (!cellIndex.has(key)) { cellIndex.set(key, cells.length); cells.push({ x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, on: true }); }
        return { m: m.toArray(), c: [col.r, col.g, col.b], cell: cellIndex.get(key), low: rand() < 0.45 };
      });
      T.items.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c instanceof THREE.Color ? c : new THREE.Color(c)); });
      im.computeBoundingSphere();
      reefSets.push({ im, items });
      underwaterMeshes.push(im);
      group.add(im);
    }
  }
  // Rebuild the reef's instance lists from the visible cells (near and in view); Low keeps ~45% of them.
  function refreshReef() {
    const low = QUALITY.level === 'low';
    for (const R of reefSets) {
      const A = R.im.instanceMatrix.array, C = R.im.instanceColor.array;
      let n = 0;
      for (const it of R.items) {
        if ((low && !it.low) || !cells[it.cell].on) continue;
        A.set(it.m, n * 16); C.set(it.c, n * 3); n++;
      }
      R.im.count = n;
      R.im.instanceMatrix.needsUpdate = true;
      R.im.instanceColor.needsUpdate = true;
    }
  }
  const frustum = new THREE.Frustum(), cellSphere = new THREE.Sphere(new THREE.Vector3(), CELL * 0.75 + 1.5), pvm = new THREE.Matrix4();
  function cullReef(camera) {
    // (every frame: ~100 sphere tests; a padded sphere so a quick look round never pops a patch in)
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pvm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const far = QUALITY.level === 'low' ? 45 : 65;
    let changed = false;
    for (const c of cells) {
      cellSphere.center.set(c.x, -1, c.z);
      const on = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) < far && frustum.intersectsSphere(cellSphere);
      if (on !== c.on) { c.on = on; changed = true; }
    }
    if (changed) refreshReef();
  }

  // ================= Dolphins leaping far out =================
  const dolphinMat = toonify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), { rim: 0.8 });
  const dolphinGeo = (() => {
    const body = new THREE.SphereGeometry(1, 20, 12);
    const p = body.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const taper = x < 0 ? 1 - 0.75 * x * x : 1 - 0.35 * x * x;
      p.setXYZ(i, x * 1.1, y * 0.24 * taper + 0.05 * x * x * (x > 0 ? 1 : 0), z * 0.22 * taper);
      const c = y < -0.2 ? new THREE.Color(0xd8e4ec) : new THREE.Color(0x5a7a98);
      col.set([c.r, c.g, c.b], i * 3);
    }
    body.setAttribute('color', new THREE.BufferAttribute(col, 3));
    body.deleteAttribute('uv');
    body.computeVertexNormals();
    const beak = colored(new THREE.ConeGeometry(0.06, 0.25, 8).rotateZ(-Math.PI / 2).translate(1.18, 0.02, 0), 0x6a88a6);
    const fin = colored(new THREE.ConeGeometry(0.12, 0.3, 4).scale(1, 1, 0.25).rotateZ(0.5).translate(-0.05, 0.3, 0), 0x4f6e8c);
    const fluke = colored(new THREE.BoxGeometry(0.12, 0.02, 0.5).translate(-1.15, 0, 0), 0x4f6e8c);
    return mergeGeometries([body.toNonIndexed(), beak, fin, fluke].map((g) => { if (g.attributes.uv) g.deleteAttribute('uv'); return g; }));
  })();
  const dolphins = [0, 1].map(() => { const m = new THREE.Mesh(dolphinGeo, dolphinMat); m.scale.setScalar(2.1); m.visible = false; group.add(m); return m; });
  // splash spray (additive points)
  const SPL = 60;
  const splashGeo = new THREE.BufferGeometry();
  splashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPL * 3), 3));
  const splashMat = new THREE.PointsMaterial({ map: glowSprite(), color: 0xffffff, size: 0.6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const splash = new THREE.Points(splashGeo, splashMat);
  splash.frustumCulled = false;
  group.add(splash);
  const splashV = new Float32Array(SPL * 3);
  let splashT = 99;
  function startSplash(x, z) {
    const p = splashGeo.attributes.position;
    for (let i = 0; i < SPL; i++) { p.setXYZ(i, x + (Math.random() - 0.5) * 0.8, 0, z + (Math.random() - 0.5) * 0.8); splashV.set([(Math.random() - 0.5) * 2.5, 2 + Math.random() * 3.5, (Math.random() - 0.5) * 2.5], i * 3); }
    p.needsUpdate = true;
    splashT = 0;
  }
  let leapT = 12, leap = null;

  // ================= A sailboat crossing the horizon =================
  const boat = new THREE.Group();
  {
    const hm = toonify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { rim: 0.8 });
    const hull = colored(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(3.2, 0.9, 1.0), 0xf4f0e6);
    const stripe = colored(new THREE.CylinderGeometry(1, 1, 0.14, 16, 1, true).scale(3.22, 1, 1.02).translate(0, -0.12, 0), 0x2f7fc8);
    const mast = colored(new THREE.CylinderGeometry(0.06, 0.08, 7.5, 6).translate(0.3, 3.75, 0), 0x8a5e3e);
    const sail = new THREE.BufferGeometry();
    sail.setAttribute('position', new THREE.Float32BufferAttribute([0.35, 7.2, 0, 0.35, 0.6, 0, -2.6, 0.7, 0.25], 3));
    sail.computeVertexNormals();
    const jib = new THREE.BufferGeometry();
    jib.setAttribute('position', new THREE.Float32BufferAttribute([0.3, 6.8, 0, 2.9, 0.5, 0.1, 0.4, 0.6, 0.2], 3));
    jib.computeVertexNormals();
    const g = mergeGeometries([hull, stripe, mast, colored(sail, 0xfffaf0), colored(jib, 0xffd8c8)].map((x) => { if (x.attributes.uv) x.deleteAttribute('uv'); return x.index ? x.toNonIndexed() : x; }));
    boat.add(new THREE.Mesh(g, hm));
    boat.scale.setScalar(2.2);
    group.add(boat);
  }

  const applyQuality = () => {
    const low = QUALITY.level === 'low';
    refreshReef();
    for (const im of Object.values(fishMeshes)) im.count = Math.round(im.userData.total * (low ? 0.5 : 1));
  };
  applyQuality();
  onQualityChange(applyQuality);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  return {
    group,
    turtle,
    // (for screenshots) start a dolphin leap now, at a given spot
    leapNow(x = 20, z = 70, yaw = 0.3) { leap = { x, z, yaw, t: 0, n: 0 }; },
    // t: time (s), dt; player: {x, z, feet}; day: 0..1
    // inside: 0..1 (you're in the hut: the underwater life is skipped); cam: camera position
    update(t, dt, player, day = 1, { inside = 0, camera = null } = {}) {
      dt = Math.min(dt, 0.1);
      const under = inside < 0.98;
      for (const im of underwaterMeshes) im.visible = under;
      turtle.visible = under;
      if (under && camera) cullReef(camera);
      // --- fish ---
      if (under) {
      for (const s of SCHOOLS) {
        // the school scatters away from you when you come close (from the pier, wading, …)
        const pdx = s.x - player.x, pdz = s.z - player.z, pd = Math.hypot(pdx, pdz);
        if (pd < 3.2) { s.scare = 1; s.retarget = 0; s.tx = s.x + (pdx / (pd + 1e-3)) * 5; s.tz = s.z + (pdz / (pd + 1e-3)) * 5; if (!okWater(s.tx, s.tz)) [s.tx, s.tz] = pickTarget(s); }
        s.scare = Math.max(0, s.scare - dt * 0.4);
        s.retarget -= dt;
        const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz);
        if (d < 0.6 || s.retarget < 0) { [s.tx, s.tz] = pickTarget(s); s.retarget = 6 + rand() * 8; }
        // steer toward the target, cruising slowly; the heading turns smoothly (the whole formation turns with it)
        const speed = 0.32 + 1.5 * s.scare;
        const turn = Math.min(1, dt * (0.9 + 2 * s.scare));
        s.vx += ((dx / (d + 1e-3)) * speed - s.vx) * turn;
        s.vz += ((dz / (d + 1e-3)) * speed - s.vz) * turn;
        s.x += s.vx * dt; s.z += s.vz * dt;
        if (Math.hypot(s.vx, s.vz) > 0.04) { const want = Math.atan2(-s.vz, s.vx); let dh = want - s.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); s.heading += dh * Math.min(1, dt * 1.2); }
        const bed = heightAt(s.x, s.z);
        s.y += (Math.max(bed + 0.3, Math.min(-0.3, bed * 0.5)) - s.y) * Math.min(1, dt * 0.8);
        s.ch = Math.cos(s.heading); s.sh = Math.sin(s.heading);
      }
      for (const f of fishes) {
        if (f.idx >= f.im.count) continue;
        const s = f.s;
        // personal slot in the school's frame (it breathes a little), plus a small wander
        const a = t * 0.4 + f.ph;
        const lx = f.ox * (1 + 0.12 * Math.sin(a)), lz = f.oz * (1 + 0.12 * Math.cos(a * 1.3));
        const tx = s.x + lx * s.ch + lz * s.sh + Math.sin(t * 0.9 + f.ph * 2) * 0.05;
        const tz = s.z - lx * s.sh + lz * s.ch + Math.cos(t * 0.8 + f.ph) * 0.05;
        const k = Math.min(1, dt * (2.2 + 2.5 * s.scare));
        f.vx += ((tx - f.x) * 2.2 + s.vx - f.vx) * k;
        f.vz += ((tz - f.z) * 2.2 + s.vz - f.vz) * k;
        f.x += f.vx * dt; f.z += f.vz * dt;
        for (const c of rocks) {
          const ox = f.x - c.x, oz = f.z - c.z, od = Math.hypot(ox, oz), R = c.r + 0.12;
          if (od < R && od > 1e-4) { f.x = c.x + (ox / od) * R; f.z = c.z + (oz / od) * R; }
        }
        const bed = heightAt(f.x, f.z);
        const ty = Math.min(-0.12 - f.size * 0.3, Math.max(bed + 0.08 + f.size * 0.3, s.y + f.oy));
        const py = f.y;
        f.y += (ty - f.y) * Math.min(1, dt * 1.5);
        const sp = Math.hypot(f.vx, f.vz);
        let dyaw = 0;
        if (sp > 0.03) { const want = Math.atan2(-f.vz, f.vx); dyaw = Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)); f.yaw += dyaw * Math.min(1, dt * 4); }
        f.pitch += (Math.atan2((f.y - py) / Math.max(dt, 1e-3), Math.max(sp, 0.2)) * 0.8 - f.pitch) * Math.min(1, dt * 3);
        f.bank += (-dyaw * 0.6 - f.bank) * Math.min(1, dt * 3);
        e.set(f.bank, f.yaw, f.pitch, 'YZX');
        m4.compose(pv.set(f.x, f.y, f.z), q.setFromEuler(e), sv.setScalar(f.size));
        f.im.setMatrixAt(f.idx, m4);
      }
      for (const im of Object.values(fishMeshes)) im.instanceMatrix.needsUpdate = true;
      }
      // --- turtle: a slow glide, surfacing now and then for a breath ---
      const u = ((t * 0.32) / turtleLen) % 1;
      turtlePath.getPointAt(u, tmp);
      turtlePath.getTangentAt(u, tmp2);
      const bed = heightAt(tmp.x, tmp.z);
      const surf = Math.pow(Math.max(0, Math.sin(t * 0.045)), 24);
      const ty = THREE.MathUtils.lerp(Math.max(bed + 0.45, -1.4), -0.18, surf);
      turtle.position.set(tmp.x, ty + 0.05 * Math.sin(t * 0.8), tmp.z);
      turtle.rotation.set(0, Math.atan2(-tmp2.z, tmp2.x), 0.05 * Math.sin(t * 0.8));
      for (const fl of flippers) fl.pivot.rotation.x = fl.side * (fl.front ? 0.5 : 0.25) * Math.sin(t * 1.3 + (fl.front ? 0 : 1.2));
      // --- dolphins: a pair leaps every so often, far out in front of the island ---
      leapT -= dt;
      if (!leap && leapT <= 0 && day > 0.2) {
        const a = -0.9 + Math.random() * 1.8, r = 70 + Math.random() * 60;
        leap = { x: Math.sin(a) * r + 5, z: Math.cos(a) * r + 15, yaw: Math.random() * Math.PI * 2, t: 0, n: 0 };
      }
      if (leap) {
        leap.t += dt;
        dolphins.forEach((dm, k) => {
          const lt = leap.t - k * 0.7 - leap.n * 0;
          const T = 1.7;
          if (lt < 0 || lt > T) { dm.visible = false; return; }
          const f = lt / T;
          const dir = tmp.set(Math.cos(leap.yaw), 0, -Math.sin(leap.yaw));
          const x = leap.x + dir.x * (f - 0.5) * 7 + k * 1.2, z = leap.z + dir.z * (f - 0.5) * 7 + k * 1.5;
          dm.visible = true;
          dm.position.set(x, getWaterHeight(x, z) - 0.6 + Math.sin(Math.PI * f) * 3.0, z);
          dm.rotation.set(0, leap.yaw, Math.cos(Math.PI * f) * 1.1, 'YXZ');
          if (Math.abs(lt - 0.08) < dt || Math.abs(lt - T + 0.08) < dt) startSplash(x, z);
        });
        if (leap.t > 3.2) { leap.n++; if (leap.n >= 2 || Math.random() < 0.4) { leap = null; leapT = 18 + Math.random() * 30; } else { leap.t = 0; leap.x += Math.cos(leap.yaw) * 9; leap.z -= Math.sin(leap.yaw) * 9; } }
      }
      if (splashT < 2) {
        splashT += dt;
        const p = splashGeo.attributes.position;
        for (let i = 0; i < SPL; i++) {
          splashV[i * 3 + 1] -= 9.8 * dt;
          p.setXYZ(i, p.getX(i) + splashV[i * 3] * dt, Math.max(0, p.getY(i) + splashV[i * 3 + 1] * dt), p.getZ(i) + splashV[i * 3 + 2] * dt);
        }
        p.needsUpdate = true;
        splashMat.opacity = 0.9 * Math.max(0, 1 - splashT / 1.4);
        splashMat.color.setScalar(0.4 + 1.4 * day);
      } else splashMat.opacity = 0;
      splash.visible = splashMat.opacity > 0.01;
      // --- sailboat: one slow crossing every ~8 minutes, west → east ---
      const bf = ((t / 480 + 0.42) % 1); // (starts out in view, south of the island)
      const bx = -520 + bf * 1040, bz = 330;
      boat.position.set(bx, getWaterHeight(bx, bz) * 0.4 + 0.2, bz);
      boat.rotation.set(0.03 * Math.sin(t * 0.7), -0.05, 0.05 * Math.sin(t * 0.5) - 0.06);
    },
  };
}
