// Life in and on the sea: schools of small bright fish in the clear shallows (boids-lite: each school
// wanders, its fish follow with their own drift, and the school scatters away when you come close),
// a sea turtle gliding a slow loop round the pier, coral and swaying sea grass on the lagoon floor,
// dolphins that now and then leap far out, and a little sailboat crossing the horizon.
// Underwater things fade with depth like the seabed (same absorption as the rocks). Instanced, few draws,
// no shadows; counts follow QUALITY.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER } from './layout.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';
import { toonify } from './toon.js';
import { QUALITY, onQualityChange } from './quality.js';
import { glowSprite } from './glow.js';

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
function underwater(mat, shared, { tail = false } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, { uWaterAbsorb: shared.uWaterAbsorb, uScatterShallow: shared.uScatterShallow, uScatterDeep: shared.uScatterDeep, uTime: shared.uTime });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vUW;${tail ? '\nuniform float uTime;\nattribute float aTail;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${tail ? `#ifdef USE_INSTANCING
{ float ph = instanceMatrix[3].x * 3.7 + instanceMatrix[3].z * 2.3;
  float sw = sin(uTime * 9.0 + ph - position.x * 7.0);
  transformed.z += sw * aTail * aTail * 0.09; }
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vUW;\nuniform vec3 uWaterAbsorb, uScatterShallow, uScatterDeep;')
      .replace('#include <opaque_fragment>', `{
  float dW = -vUW.y;
  if (dW > 0.0) {
    vec3 Vw = normalize(cameraPosition - vUW);
    // (a little clearer than the seabed, so the life down there keeps its colour)
    float path = (dW * 1.2 + dW / max(Vw.y, 0.12)) * 0.5;
    vec3 T = exp(-uWaterAbsorb * vec3(0.3, 0.85, 0.85) * path); // stylised: warm colours survive a little longer
    outgoingLight = outgoingLight * T + mix(uScatterShallow, uScatterDeep, smoothstep(2.5, 14.0, dW)) * (1.0 - T);
  }
}
#include <opaque_fragment>`);
  };
  const prevKey = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => `${prevKey}|uw${tail ? 't' : ''}`;
  return mat;
}

// A small fish, nose at +x (0.3 m long before scaling). aTail: 0 at the head … 1 at the tail tip.
function fishGeometry() {
  const parts = [];
  const body = new THREE.SphereGeometry(1, 14, 10);
  { const p = body.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * 0.15 * (x < 0 ? 1.05 : 1), p.getY(i) * 0.075 * (1 - 0.25 * Math.max(0, -x)), p.getZ(i) * 0.035); } body.computeVertexNormals(); }
  parts.push(body);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.13, 0, 0, -0.24, 0.07, 0, -0.24, -0.07, 0, -0.13, 0, 0, -0.24, -0.07, 0, -0.24, 0.07, 0], 3));
  tail.computeVertexNormals();
  parts.push(tail);
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute([0.05, 0.06, 0, -0.08, 0.1, 0, -0.1, 0.05, 0, 0.05, 0.06, 0, -0.1, 0.05, 0, -0.08, 0.1, 0], 3));
  dorsal.computeVertexNormals();
  parts.push(dorsal);
  const g = mergeGeometries(parts.map((x) => { const y = x.index ? x.toNonIndexed() : x; y.deleteAttribute('uv'); return y; }));
  const P = g.attributes.position, tailA = new Float32Array(P.count), col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i);
    tailA[i] = Math.min(1, Math.max(0, (0.08 - x) / 0.32));
    // lighter belly, a darker back; a pale stripe band behind the head (reads as clownfish/damsel markings when tinted)
    let k = 0.82 + 0.35 * Math.max(0, -y / 0.075) - 0.15 * Math.max(0, y / 0.075);
    if (Math.abs(x - 0.06) < 0.018 || Math.abs(x + 0.05) < 0.016) k = 1.6;
    col.set([k, k, k], i * 3);
  }
  g.setAttribute('aTail', new THREE.BufferAttribute(tailA, 1));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function createSeaLife({ shared, heightAt, getWaterHeight }) {
  const group = new THREE.Group();
  group.name = 'sealife';
  const rand = mulberry32(31337);
  const low = QUALITY.level === 'low';
  const depthAt = (x, z) => -heightAt(x, z); // water depth below sea level
  const thin = []; // coral and sea grass: fewer on Low

  // ================= Fish schools =================
  const SCHOOLS = [
    { ax: PIER.x + 2.5, az: PIER.z0 + 6, r: 5, n: 14, cols: [0xffd23f, 0xffe066] },         // yellow tangs by the pier
    { ax: PIER.x - 3.5, az: PIER.z0 + 9, r: 5, n: 12, cols: [0x3a7ff0, 0x5aa0ff] },        // blue
    { ax: PIER.x + 1, az: PIER.z1 + 3, r: 6, n: 16, cols: [0xff8a3a, 0xff6a2a] },          // orange (white bands)
    { ax: -5, az: 18, r: 5, n: 12, cols: [0xff7ab0, 0xffa0c8] },                           // pink
    { ax: 13, az: 15, r: 6, n: 14, cols: [0x9ee8f0, 0xd8f4f8] },                           // silver-blue
    { ax: PIER.x + 8, az: PIER.z0 + 10, r: 5, n: 10, cols: [0x5ee0a0, 0xffd23f] },
  ].slice(0, low ? 3 : 6);
  const fishGeo = fishGeometry();
  const fishMat = toonify(underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide }), shared, { tail: true }), { rim: 0 });
  const totalFish = SCHOOLS.reduce((n, s) => n + s.n, 0);
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, totalFish);
  fish.frustumCulled = false;
  group.add(fish);
  const okWater = (x, z) => { const d = depthAt(x, z); return d > 0.7 && d < 4.5; };
  const pickTarget = (s) => {
    for (let k = 0; k < 30; k++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * s.r;
      const x = s.ax + Math.cos(a) * r, z = s.az + Math.sin(a) * r;
      if (okWater(x, z) && !(Math.abs(x - PIER.x) < 1.0 && z > PIER.z0 && z < PIER.z1 + 0.5)) return [x, z];
    }
    return [s.ax, s.az];
  };
  const fishes = [];
  let fi = 0;
  for (const s of SCHOOLS) {
    const [x, z] = pickTarget(s);
    Object.assign(s, { x, z, vx: 0, vz: 0, tx: x, tz: z, retarget: 0, scare: 0 });
    for (let i = 0; i < s.n; i++, fi++) {
      const f = { s, ox: (rand() - 0.5) * 1.8, oz: (rand() - 0.5) * 1.8, oy: rand(), ph: rand() * 6.28, x: x + (rand() - 0.5), z: z + (rand() - 0.5), y: -0.6, vx: 0, vz: 0, yaw: 0, size: 0.9 + rand() * 0.5 };
      fishes.push(f);
      fish.setColorAt(fi, new THREE.Color(s.cols[i % s.cols.length]));
    }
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

  // ================= Coral and sea grass on the lagoon floor =================
  {
    const cm = toonify(underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), shared), { rim: 0 });
    const types = [];
    // branching coral
    { const ps = []; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28, t = 0.3 + (i % 3) * 0.15; const g = new THREE.CylinderGeometry(0.025, 0.04, t * 1.6, 6).translate(0, t * 0.8, 0); g.applyMatrix4(M(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08, Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4)); ps.push(g); ps.push(new THREE.SphereGeometry(0.04, 6, 4).applyMatrix4(M(Math.cos(a) * 0.08 + Math.sin(Math.sin(a) * 0.4) * t * 1.6 * -0, t * 1.55, Math.sin(a) * 0.08))); } types.push(mergeGeometries(ps.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }))); }
    // brain coral (bumpy dome)
    { const g = mergeVertices(new THREE.IcosahedronGeometry(0.3, 3).deleteAttribute('normal').deleteAttribute('uv')); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.06 * Math.sin(x * 40 + Math.sin(z * 30) * 2) ; p.setXYZ(i, x * k, Math.max(-0.05, y * k * 0.7), z * k); } g.computeVertexNormals(); types.push(g.toNonIndexed()); }
    // sea fan (a flat, lobed disc standing up)
    { const s = new THREE.Shape(); for (let i = 0; i <= 24; i++) { const a = Math.PI * (i / 24); const r = 0.42 * (0.8 + 0.2 * Math.sin(i * 1.7)); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const g = new THREE.ShapeGeometry(s).toNonIndexed(); g.deleteAttribute('uv'); types.push(g); }
    // tube sponges
    { const ps = []; for (let i = 0; i < 5; i++) { const h = 0.2 + (i % 3) * 0.12; const g = new THREE.CylinderGeometry(0.05, 0.045, h, 8, 1, true).translate(Math.cos(i * 1.3) * 0.08, h / 2, Math.sin(i * 1.3) * 0.08); g.deleteAttribute('uv'); ps.push(g.toNonIndexed()); } types.push(mergeGeometries(ps)); }
    const COLS = [0xff7a8a, 0xff9a4a, 0xb070e0, 0xffd04a, 0x40c8c0, 0xff5aa0, 0xf6f0e0];
    const N = low ? 90 : 300;
    const spots = [];
    for (let k = 0; k < 20000 && spots.length < N; k++) {
      const a = rand() * Math.PI * 2, r = 16 + Math.sqrt(rand()) * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 + 6;
      const d = depthAt(x, z);
      if (d < 1.0 || d > 4.5) continue;
      if (Math.abs(x - PIER.x) < 1.4 && z > PIER.z0 - 1 && z < PIER.z1 + 1) continue;
      // in clusters (a low-frequency mask)
      if (fbm3(v3, x * 0.08, 0, z * 0.08, 3) < 0.05) continue;
      spots.push([x, z]);
    }
    types.forEach((geo, ti) => {
      const mine = spots.filter((_, i) => i % types.length === ti);
      const im = new THREE.InstancedMesh(geo, cm, mine.length);
      mine.forEach(([x, z], i) => {
        const s = 1.0 + rand() * 1.1;
        im.setMatrixAt(i, M(x, heightAt(x, z) - 0.03, z, ti === 2 ? (rand() - 0.5) * 0.3 : 0, rand() * 6.28, 0, s));
        im.setColorAt(i, new THREE.Color(COLS[Math.floor(rand() * COLS.length)]));
      });
      if (!geo.attributes.color) { const n = geo.attributes.position.count, c = new Float32Array(n * 3).fill(1); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      im.computeBoundingSphere();
      im.userData.total = im.count;
      thin.push(im);
      group.add(im);
    });
    // sea grass: swaying blades in meadows near the shore
    const blade = new THREE.PlaneGeometry(0.07, 1, 1, 4).translate(0, 0.5, 0);
    { const p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.7)); } blade.deleteAttribute('uv'); }
    const gm = new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.8, side: THREE.DoubleSide });
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ float ph = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z * 0.7;
  float k = position.y * position.y;
  transformed.x += sin(uTime * 1.1 + ph) * 0.18 * k;
  transformed.z += cos(uTime * 0.8 + ph * 1.3) * 0.1 * k; }`);
      // both sides lit like the front (no black backsides)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n#endif');
    };
    gm.customProgramCacheKey = () => 'ls-seagrass';
    toonify(underwater(gm, shared), { rim: 0 });
    const NG = low ? 600 : 1800;
    const grass = new THREE.InstancedMesh(blade, gm, NG);
    let g = 0;
    for (let patch = 0; patch < 40 && g < NG; patch++) {
      let cx = 0, cz = 0, ok = false;
      for (let k = 0; k < 60 && !ok; k++) { const a = rand() * 6.28, r = 15 + rand() * 14; cx = Math.cos(a) * r; cz = Math.sin(a) * r + 4; const d = depthAt(cx, cz); ok = d > 0.5 && d < 2.2 && !(Math.abs(cx - PIER.x) < 1.3 && cz > PIER.z0 - 1); }
      if (!ok) continue;
      const n = 30 + Math.floor(rand() * 40);
      for (let i = 0; i < n && g < NG; i++) {
        const x = cx + (rand() - 0.5) * 2.2, z = cz + (rand() - 0.5) * 2.2;
        const d = depthAt(x, z);
        if (d < 0.4) continue;
        const h = Math.min(d - 0.15, 0.35 + rand() * 0.5);
        grass.setMatrixAt(g, M(x, heightAt(x, z) - 0.02, z, (rand() - 0.5) * 0.3, rand() * 6.28, 0, 1, h, 1));
        grass.setColorAt(g, new THREE.Color().setHSL(0.22 + rand() * 0.1, 0.6, 0.45 + rand() * 0.15));
        g++;
      }
    }
    grass.count = g;
    grass.userData.total = g;
    thin.push(grass);
    grass.computeBoundingSphere();
    group.add(grass);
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

  const applyQuality = () => { for (const im of thin) im.count = Math.round(im.userData.total * (QUALITY.level === 'low' ? 0.4 : 1)); };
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
    update(t, dt, player, day = 1) {
      dt = Math.min(dt, 0.1);
      // --- fish ---
      for (const s of SCHOOLS) {
        // the school scatters away from you when you come close (from the pier, wading, …)
        const pdx = s.x - player.x, pdz = s.z - player.z, pd = Math.hypot(pdx, pdz);
        if (pd < 3.2) { s.scare = 1; s.retarget = 0; s.tx = s.x + (pdx / (pd + 1e-3)) * 5; s.tz = s.z + (pdz / (pd + 1e-3)) * 5; if (!okWater(s.tx, s.tz)) [s.tx, s.tz] = pickTarget(s); }
        s.scare = Math.max(0, s.scare - dt * 0.4);
        s.retarget -= dt;
        const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz);
        if (d < 0.6 || s.retarget < 0) { [s.tx, s.tz] = pickTarget(s); s.retarget = 6 + rand() * 8; }
        const speed = 0.55 + 1.6 * s.scare;
        s.vx += ((dx / (d + 1e-3)) * speed - s.vx) * Math.min(1, dt * 0.8);
        s.vz += ((dz / (d + 1e-3)) * speed - s.vz) * Math.min(1, dt * 0.8);
        s.x += s.vx * dt; s.z += s.vz * dt;
      }
      fishes.forEach((f, i) => {
        const s = f.s;
        // personal slot in the school (it breathes and turns), plus a little noise
        const a = t * 0.3 + f.ph;
        const tx = s.x + f.ox * (1 + 0.3 * Math.sin(a)) + Math.sin(t * 0.7 + f.ph * 2) * 0.3;
        const tz = s.z + f.oz * (1 + 0.3 * Math.cos(a)) + Math.cos(t * 0.6 + f.ph) * 0.3;
        const k = Math.min(1, dt * (1.6 + 2 * s.scare));
        f.vx += ((tx - f.x) * 1.4 - f.vx) * k;
        f.vz += ((tz - f.z) * 1.4 - f.vz) * k;
        f.x += f.vx * dt; f.z += f.vz * dt;
        const bed = heightAt(f.x, f.z);
        const ty = Math.min(-0.22, Math.max(bed + 0.18, -0.35 - f.oy * 0.9));
        f.y += (ty - f.y) * Math.min(1, dt * 2);
        const sp = Math.hypot(f.vx, f.vz);
        if (sp > 0.05) { const want = Math.atan2(-f.vz, f.vx); let dy = want - f.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); f.yaw += dy * Math.min(1, dt * 5); }
        e.set(0, f.yaw, 0);
        m4.compose(pv.set(f.x, f.y, f.z), q.setFromEuler(e), sv.setScalar(f.size * 1.25));
        fish.setMatrixAt(i, m4);
      });
      fish.instanceMatrix.needsUpdate = true;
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
