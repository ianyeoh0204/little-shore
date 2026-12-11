// Geometry for the lagoon's life, all generated in code:
//  - small, rounded tropical fish (egg-shaped body with real volume, forked tail, dorsal/anal/pectoral fins,
//    big dark eyes) in four colour sets: blue tang (yellow tail), clownfish orange with white bands,
//    yellow with blue stripes, turquoise with pink accents. Length 1 before scaling (0.08–0.2 m in the world).
//    Bands/stripes are drawn in the fragment shader from the local position (crisp at any size).
//  - a reef kit: brain-coral domes, branching coral, sea fans, tube coral, anemones, soft sea-grass clumps,
//    starfish and scallop shells.
// Every piece carries `color` (baked shading/pattern, tinted per instance) and `aSway` (0 rooted … 1 free to
// sway in the swell) so one material draws the whole reef.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';

const v3 = makeValue3(613);
const _c = new THREE.Color();

// → non-indexed geometry with only position, normal, color (from colorFn(x, y, z, out)) and aSway
function bake(geo, colorFn, swayFn = () => 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position, n = P.count;
  const col = new Float32Array(n * 3), sw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    _c.setRGB(1, 1, 1);
    colorFn(x, y, z, _c);
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    sw[i] = swayFn(x, y, z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  return g;
}
const UP = new THREE.Vector3(0, 1, 0);
function tube(a, b, r0, r1, sides = 6) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

// ======================= Fish =======================
const FISH = {
  tang: { body: 0x2f72f2, back: 0x1c3c9e, belly: 0x9ad0ff, fin: 0x2a5ad8, tail: 0xffd23f, hh: 0.2, len: 0.34 },
  clown: { body: 0xff7a22, back: 0xf05a16, belly: 0xffa860, fin: 0xff8a30, tail: 0xff8a30, hh: 0.15, len: 0.33 },
  yellow: { body: 0xffd83a, back: 0xffc41e, belly: 0xfff4b8, fin: 0xffe46a, tail: 0xffe46a, hh: 0.23, len: 0.3 },
  reef: { body: 0x26cbbf, back: 0x15948f, belly: 0xb6f4e6, fin: 0xff86b8, tail: 0xff86b8, hh: 0.15, len: 0.36 },
};
export const FISH_SPECIES = Object.keys(FISH);

// A fish, nose at +x, length ≈ 1. Attributes: color, aTail (0 head … 1 tail tip), aFish (species index, part:
// 0 body, 1 fin, 2 eye).
export function fishGeometry(kind) {
  const S = FISH[kind], si = FISH_SPECIES.indexOf(kind);
  const hh = S.hh, L = S.len, hw = 0.105;
  const parts = [];
  const add = (g, part, color) => {
    const x = bake(g, (px, py, pz, c) => color(px, py, pz, c));
    const n = x.attributes.position.count, k = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { k[i * 2] = si; k[i * 2 + 1] = part; }
    x.setAttribute('aFish', new THREE.BufferAttribute(k, 2));
    parts.push(x);
  };
  // body: an egg, deep and narrow, tapering to a slim tail stalk
  const body = new THREE.SphereGeometry(1, 16, 10);
  {
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
      const back = X < 0 ? Math.pow(-X, 1.5) : 0;
      const front = X > 0 ? X * X : 0;
      p.setXYZ(i, X * L, Y * hh * (1 - 0.62 * back) * (1 - 0.18 * front) + 0.02 * X * (Y > 0 ? 1 : 0), Z * hw * (1 - 0.55 * back) * (1 - 0.1 * front));
    }
    body.computeVertexNormals();
  }
  const cBody = new THREE.Color(S.body), cBack = new THREE.Color(S.back), cBelly = new THREE.Color(S.belly);
  add(body, 0, (x, y, z, c) => {
    const t = y / hh;
    c.copy(cBody).lerp(cBack, THREE.MathUtils.smoothstep(t, 0.15, 0.9)).lerp(cBelly, THREE.MathUtils.smoothstep(-t, 0.25, 0.85));
  });
  const finCol = (hex, tipHex = null) => {
    const a = new THREE.Color(hex), b = tipHex ? new THREE.Color(tipHex) : a.clone().multiplyScalar(0.8);
    return (x, y, z, c) => c.copy(a).lerp(b, Math.min(1, Math.hypot(x + 0.2, y) * 2.2));
  };
  const shape = (pts) => {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return new THREE.ShapeGeometry(s, 2);
  };
  // forked tail
  add(shape([[-L * 0.86, 0.045], [-L - 0.2, 0.2], [-L - 0.13, 0.07], [-L - 0.1, 0], [-L - 0.13, -0.07], [-L - 0.2, -0.2], [-L * 0.86, -0.045]]), 1, finCol(S.tail));
  // dorsal and anal fins
  add(shape([[0.16, hh * 0.86], [0.02, hh + 0.1], [-0.16, hh + 0.08], [-L * 0.85, hh * 0.32], [-L * 0.6, hh * 0.45]]), 1, finCol(S.fin));
  add(shape([[0.0, -hh * 0.85], [-0.12, -hh - 0.06], [-L * 0.85, -hh * 0.3], [-L * 0.55, -hh * 0.55]]), 1, finCol(S.fin));
  // pectoral fins (little paddles on the sides)
  for (const s of [1, -1]) {
    const g = new THREE.CircleGeometry(0.06, 8).scale(1.3, 0.7, 1);
    g.rotateY(s * 0.9).rotateZ(-0.4).translate(0.12, -hh * 0.25, s * hw * 0.85);
    add(g, 1, finCol(S.fin));
  }
  // eyes: a white ring and a big dark pupil
  for (const s of [1, -1]) {
    add(new THREE.SphereGeometry(0.052, 8, 5).scale(1, 1, 0.5).translate(L * 0.66, hh * 0.22, s * hw * 0.62), 2, (x, y, z, c) => c.setRGB(0.96, 0.95, 0.9));
    add(new THREE.SphereGeometry(0.036, 8, 5).scale(1, 1, 0.5).translate(L * 0.68, hh * 0.22, s * hw * 0.78), 2, (x, y, z, c) => c.setRGB(0.03, 0.03, 0.05));
  }
  const g = mergeGeometries(parts);
  const P = g.attributes.position, tail = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) tail[i] = Math.min(1, Math.max(0, (0.12 - P.getX(i)) / (L + 0.32)));
  g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
  g.computeBoundingSphere();
  return g;
}
// fragment patterns per species (local body coordinates in vFishL, species/part in vFishK)
export const FISH_PATTERN_GLSL = /* glsl */ `
{
  float sp = vFishK.x, part = vFishK.y;
  vec3 lp = vFishL;
  if (part < 0.5) {
    if (sp < 0.5) {
      // tang: a dark sweep along the upper flank
      float sweep = abs(lp.y - 0.06 - 0.05 * sin(lp.x * 7.0 + 0.6)) - 0.03 * smoothstep(0.3, -0.2, lp.x);
      float aa = fwidth(sweep) + 1e-4;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.07, 0.18), (1.0 - smoothstep(-aa, aa, sweep)) * smoothstep(0.28, 0.12, lp.x) * smoothstep(-0.3, -0.12, lp.x));
    } else if (sp < 1.5) {
      // clownfish: three white bands with thin dark edges
      float b = min(min(abs(lp.x - 0.19) - 0.04, abs(lp.x + 0.03) - 0.045), abs(lp.x + 0.24) - 0.028);
      float aa = fwidth(b) + 1e-4;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.05, 0.04), 1.0 - smoothstep(0.012 - aa, 0.012 + aa, b));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.98, 0.95), 1.0 - smoothstep(-aa, aa, b));
    } else if (sp < 2.5) {
      // yellow with two bright cyan stripes along the flanks (none on the back, so it stays yellow from above)
      float s = min(abs(lp.y - 0.02), abs(lp.y + 0.075)) - 0.013;
      float aa = fwidth(s) + 1e-4;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.85, 1.0), (1.0 - smoothstep(-aa, aa, s)) * smoothstep(0.24, 0.16, lp.x) * smoothstep(0.03, 0.06, abs(lp.z)));
      float eb = abs(lp.x - 0.21) - 0.025;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.12, 0.1), (1.0 - smoothstep(-fwidth(eb), fwidth(eb), eb)) * 0.85);
    } else {
      // turquoise: a pink face and a soft scale shimmer
      diffuseColor.rgb *= 0.93 + 0.07 * sin(lp.x * 95.0) * sin(lp.y * 95.0);
      float face = smoothstep(0.2, 0.26, lp.x + 0.04 * sin(lp.y * 30.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.55, 0.75), face * 0.85);
    }
  } else if (part < 1.5) {
    // fins: fine rays, a little translucent-looking at the edges
    diffuseColor.rgb *= 0.86 + 0.14 * sin(atan(lp.y, lp.x + 0.2) * 60.0);
  }
}`;

// ======================= Reef kit =======================
// brain coral: a dome with meandering ridges
export function brainCoral() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position, groove = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = fbm3(v3, x * 2.2, y * 2.2, z * 2.2, 2);
    const m = Math.abs(Math.sin(x * 13 + Math.sin(z * 9 + y * 4) * 2.2 + w * 5));
    const k = 1 + 0.045 * Math.pow(m, 0.6) + 0.06 * w;
    groove[i] = m;
    y = y < 0 ? y * 0.12 : y * 0.72;
    p.setXYZ(i, x * k * 0.3, y * k * 0.3, z * k * 0.3);
  }
  g.computeVertexNormals();
  g.setAttribute('aG', new THREE.BufferAttribute(groove, 1));
  const ni = g.toNonIndexed();
  const G = ni.attributes.aG;
  let i = 0;
  return bake(ni, (x, y, z, c) => { const m = G.getX(i++); const k = 0.66 + 0.4 * Math.pow(m, 0.7) + y * 0.5; c.setRGB(k, k, k * 0.98); });
}
// branching (staghorn) coral: thick limbs forking upward, pale rounded tips
export function branchCoral(seed = 1) {
  const rand = mulberry32(seed);
  const parts = [];
  function grow(a, dir, len, r, depth) {
    const b = a.clone().addScaledVector(dir, len);
    parts.push(tube(a, b, r, r * 0.78, depth === 2 ? 6 : 5));
    if (depth === 0) { parts.push(new THREE.SphereGeometry(r * 0.95, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(b.x, b.y, b.z)); return; }
    const kids = 2;
    for (let k = 0; k < kids; k++) {
      const an = rand() * Math.PI * 2;
      const d = dir.clone().multiplyScalar(0.75).add(new THREE.Vector3(Math.cos(an), 0.35, Math.sin(an)).multiplyScalar(0.55)).normalize();
      grow(b, d, len * (0.7 + rand() * 0.2), r * 0.78, depth - 1);
    }
  }
  for (let i = 0; i < 6; i++) {
    const an = (i / 6) * Math.PI * 2 + rand() * 0.6;
    grow(new THREE.Vector3(Math.cos(an) * 0.05, 0, Math.sin(an) * 0.05), new THREE.Vector3(Math.cos(an) * 0.45, 1, Math.sin(an) * 0.45).normalize(), 0.13 + rand() * 0.05, 0.03, 2);
  }
  const g = mergeGeometries(parts.map((x) => { x.deleteAttribute('uv'); return x.index ? x.toNonIndexed() : x; }));
  g.computeBoundingBox();
  const top = g.boundingBox.max.y;
  return bake(g, (x, y, z, c) => { const t = y / top; const k = 0.7 + 0.55 * t * t; c.setRGB(k, k, k); }, (x, y) => 0.35 * Math.pow(y / top, 2));
}
// sea fan: a lacy, lobed fan on a short stalk, gently curved
export function seaFan() {
  const R = 0.5, rings = 9, spokes = 30;
  const pos = [], idx = [];
  const edge = (a) => R * (0.82 + 0.1 * Math.sin(a * 7.3) + 0.08 * Math.sin(a * 13.1 + 1));
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= spokes; i++) {
      const a = 0.12 + (Math.PI - 0.24) * (i / spokes);
      const r = 0.05 + (edge(a) - 0.05) * (j / rings);
      const x = Math.cos(a) * r, y = Math.sin(a) * r + 0.1;
      pos.push(x, y, 0.1 * Math.sin(x * 4) * (y / R));
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < spokes; i++) {
    const a = j * (spokes + 1) + i, b = a + 1, c = a + spokes + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const fan = new THREE.BufferGeometry();
  fan.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fan.setIndex(idx);
  fan.computeVertexNormals();
  const stalk = new THREE.CylinderGeometry(0.02, 0.035, 0.14, 6).translate(0, 0.07, 0);
  stalk.deleteAttribute('uv');
  const g = mergeGeometries([fan.toNonIndexed(), stalk.toNonIndexed()]);
  return bake(g, (x, y, z, c) => {
    // a lattice of darker veins over a lighter web, the rim brighter
    const a = Math.atan2(y - 0.1, x), r = Math.hypot(x, y - 0.1);
    const vein = Math.max(Math.pow(Math.abs(Math.cos(a * 15)), 18), Math.pow(Math.abs(Math.cos(r * 40)), 18));
    const k = (0.95 + 0.3 * (r / R)) * (1 - 0.32 * vein);
    c.setRGB(k, k, k);
  }, (x, y) => Math.max(0, (y - 0.1) / R) * 0.8);
}
// tube coral / sponges: a cluster of thick-lipped tubes, darker inside
export function tubeCoral(seed = 2) {
  const rand = mulberry32(seed);
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + rand(), d = i ? 0.06 + rand() * 0.08 : 0;
    const h = 0.16 + rand() * 0.22, r = 0.045 + rand() * 0.025;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.sin(a) * 0.25 * (d / 0.14), 0, -Math.cos(a) * 0.25 * (d / 0.14)));
    const outer = new THREE.CylinderGeometry(r, r * 0.85, h, 10, 1, true).translate(0, h / 2, 0).applyMatrix4(tilt).translate(x, 0, z);
    const inner = new THREE.CylinderGeometry(r * 0.72, r * 0.6, h * 0.96, 10, 1, true).translate(0, h / 2 + 0.002, 0);
    { const ix = inner.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } }
    inner.computeVertexNormals();
    inner.applyMatrix4(tilt).translate(x, 0, z);
    const rim = new THREE.TorusGeometry(r * 0.86, r * 0.16, 4, 12).rotateX(Math.PI / 2).translate(0, h, 0).applyMatrix4(tilt).translate(x, 0, z);
    for (const [g, kind] of [[outer, 0], [inner, 1], [rim, 2]]) {
      g.deleteAttribute('uv');
      parts.push(bake(g, (px, py, pz, c) => {
        const k = kind === 1 ? 0.38 : kind === 2 ? 1.18 : 0.75 + 0.35 * (py / h);
        c.setRGB(k, k, k);
      }, (px, py) => 0.12 * (py / 0.4)));
    }
  }
  return mergeGeometries(parts);
}
// sea anemone: a soft column with a crown of plump, curling tentacles that sway; bright rounded tips
export function anemone(seed = 3) {
  const rand = mulberry32(seed);
  const parts = [];
  const col = new THREE.CylinderGeometry(0.07, 0.085, 0.06, 10).translate(0, 0.03, 0);
  col.deleteAttribute('uv');
  parts.push(bake(col, (x, y, z, c) => c.setRGB(0.62, 0.58, 0.6)));
  const N = 22;
  for (let i = 0; i < N; i++) {
    const ring = i % 3, a = (i / N) * Math.PI * 2 + rand() * 0.25;
    const r0 = [0.02, 0.045, 0.065][ring], len = 0.09 + rand() * 0.05 - ring * 0.01, curl = 0.25 + ring * 0.35 + rand() * 0.2;
    const t = new THREE.CylinderGeometry(0.013, 0.019, len, 5, 2).translate(0, len / 2, 0);
    t.deleteAttribute('uv');
    const tip = new THREE.SphereGeometry(0.016, 5, 3).translate(0, len, 0);
    tip.deleteAttribute('uv');
    const g = mergeGeometries([t.toNonIndexed(), tip.toNonIndexed()]);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k), f = y / len; p.setX(k, p.getX(k) + curl * len * f * f); p.setY(k, y * (1 - 0.15 * curl * f * f)); }
    g.computeVertexNormals();
    g.rotateY(-a);
    g.translate(Math.cos(a) * r0, 0.055, Math.sin(a) * r0);
    parts.push(bake(g, (x, y, z, c) => {
      const f = Math.min(1, Math.max(0, (y - 0.055) / 0.12));
      const k = 0.92 + 0.45 * f * f;
      c.setRGB(k, k, k);
    }, (x, y, z) => Math.min(1, Math.max(0, (y - 0.05) / 0.11)) * 1.2));
  }
  return mergeGeometries(parts);
}
// a clump of soft sea-grass ribbons with rounded tips, darker at the base
export function seaGrassClump(seed = 4) {
  const rand = mulberry32(seed);
  const parts = [];
  const n = 9 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const h = 0.22 + rand() * 0.36, w = 0.042 + rand() * 0.02;
    const g = new THREE.PlaneGeometry(1, 1, 1, 7).translate(0, 0.5, 0);
    const p = g.attributes.position;
    const lean = 0.3 + rand() * 0.4, twist = (rand() - 0.5) * 1.4;
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k), v = p.getY(k);
      const round = v > 0.82 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((v - 0.82) / 0.18, 2))) : 1;
      const width = w * (0.85 + 0.15 * Math.sin(v * 3)) * round;
      const a = twist * v;
      p.setXYZ(k, u * width * Math.cos(a) + 0.04 * Math.sin(v * 5 + i) * v * h, v * h * (1 - 0.25 * lean * v), u * width * Math.sin(a) + lean * v * v * h);
    }
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    g.rotateY((i / n) * Math.PI * 2 + rand() * 0.6);
    g.translate((rand() - 0.5) * 0.1, 0, (rand() - 0.5) * 0.1);
    parts.push(bake(g, (x, y, z, c) => {
      const t = Math.min(1, y / 0.5);
      c.setRGB(0.55 + 0.65 * t, 0.62 + 0.6 * t, 0.5 + 0.4 * t);
    }, (x, y) => Math.pow(y / 0.55, 1.3)));
  }
  return mergeGeometries(parts);
}
// starfish: five soft, plump arms with little bumps
export function starfish() {
  const g = new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const arm = 0.32 + 0.68 * Math.pow(Math.abs(Math.cos((a * 5) / 2)), 2.2);
    const r = Math.hypot(x, z);
    p.setXYZ(i, x * arm * 0.1, y * 0.028 * (0.5 + arm * 0.6) * (1 - 0.4 * r) + 0.004, z * arm * 0.1);
  }
  g.computeVertexNormals();
  return bake(g, (x, y, z, c) => {
    const bump = Math.pow(Math.abs(Math.sin(x * 160) * Math.sin(z * 160)), 6);
    const k = 0.85 + 0.25 * (y / 0.03) + 0.3 * bump;
    c.setRGB(k, k, k);
  });
}
// scallop shell: a ribbed, slightly domed fan
export function scallop() {
  const rings = 6, spokes = 22, R = 0.05;
  const pos = [], idx = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= spokes; i++) {
    const a = -0.15 + (Math.PI + 0.3) * (i / spokes), r = R * (j / rings) * (1 + 0.04 * Math.cos(a * 18));
    const x = Math.cos(a) * r, z = Math.sin(a) * r - R * 0.4;
    pos.push(x, 0.012 * (1 - Math.pow(j / rings, 2)) + 0.003 * Math.cos(a * 18) * (j / rings) + 0.004, z);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < spokes; i++) {
    const a = j * (spokes + 1) + i, b = a + 1, c = a + spokes + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return bake(g, (x, y, z, c) => { const a = Math.atan2(z + R * 0.4, x); const k = 0.85 + 0.25 * Math.cos(a * 18); c.setRGB(k, k * 0.97, k * 0.94); });
}
