// Cute outdoor decorations around the hut, the beach and the pier: a striped hammock between two palms,
// a rope swing on a leaning palm, bunting across the porch and over the garden, wind chimes, a mailbox,
// surfboards, beach chairs under an umbrella, a flower garden with a picket fence, paper lanterns,
// a sandcastle, a tide pool with starfish and shells, buoys and a fishing net on the pier, potted plants
// by the steps, a "Little Shore" sign and a bench at the end of the pier.
// Static pieces are merged into a few vertex-coloured meshes (soft cel look via toon.js); the few that
// move (hammock, swing, chimes, bunting, garden flowers, floating buoys) are separate and animated cheaply.
// Solid things get colliders; the Stroll's path and the pier's middle stay clear.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUT, PIER, DECOR } from './layout.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';
import { createGlow } from './glow.js';
import { toonify } from './toon.js';
import { QUALITY, onQualityChange } from './quality.js';

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}
const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const v3 = makeValue3(5);

// Collects geometry with a colour per piece (multiplied into any vertex colours it already has).
class Batch {
  constructor() { this.geos = []; }
  add(geo, matrix, color = 0xffffff) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    const own = g.attributes.color;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r * (own ? own.getX(i) : 1); col[i * 3 + 1] = c.g * (own ? own.getY(i) : 1); col[i * 3 + 2] = c.b * (own ? own.getZ(i) : 1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
    return this;
  }
  build(material, { cast = true } = {}) {
    if (!this.geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.geos), material);
    m.castShadow = cast; m.receiveShadow = true;
    this.geos.forEach((g) => g.dispose()); this.geos = [];
    return m;
  }
}

// a lumpy rock / foliage blob (noised icosphere), lighter on top
function blob(r, detail, amp, seed, mottle = 0, smooth = true) {
  const g = smooth ? mergeVertices(new THREE.IcosahedronGeometry(r, detail).deleteAttribute('normal').deleteAttribute('uv')) : new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
    const k = 1 + amp * fbm3(v3, x * 1.7 + seed, y * 1.7, z * 1.7 - seed, 3);
    p.setXYZ(i, x * k * r, y * k * r, z * k * r);
    const s = 1 - mottle + mottle * (0.55 + 0.45 * y + 0.25 * v3(x * 6 + seed, y * 6, z * 6));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.3, s);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// a segment (cylinder) from a to b
function rod(a, b, r0, r1 = r0, sides = 6) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
// rope sagging between a and b
function ropeGeo(a, b, sag, r = 0.012, segs = 16) {
  const pts = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs * 2, r, 5);
}

const C = {
  coral: 0xf0705c, butter: 0xf6d06a, turq: 0x46b8b0, pink: 0xf6a8b8, cream: 0xfbf1dc, sky: 0x78c4ea, lilac: 0xb9a0e8,
  wood: 0xb8835a, woodL: 0xd9ac78, woodD: 0x8a5e3e, rope: 0xcaa874, white: 0xf8f4ec, sand: 0xdcb886, terracotta: 0xd9795a,
  leaf: 0x4fa04a, leafL: 0x86c45a, rock: 0x9a8a78,
};
const FLAGS = [C.coral, C.butter, C.turq, C.pink, C.cream, C.sky, C.lilac];

export function createDecorations({ shared, collision, heightAt, getWaterHeight, palms }) {
  const group = new THREE.Group();
  group.name = 'decorations';
  const rand = mulberry32(4711);
  const matte = toonify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const gloss = toonify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
  const cloth = toonify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  const B = { matte: new Batch(), gloss: new Batch(), cloth: new Batch() };
  const ground = (x, z) => heightAt(x, z);
  const lanternSpots = [];
  const animated = []; // fn(t, wind)

  const D = HUT.d / 2, W = HUT.w / 2, T = HUT.wall;
  const F = HUT.floorY, Yt = F + HUT.height;
  const PZ = HUT.z + D + T + HUT.porchDepth; // porch front edge (world z)
  const doorX = HUT.x + (HUT.door.x0 + HUT.door.x1) / 2;

  // Palm sway at a point on a trunk (mirrors the GPU wind in vegetation.js) so things hung on palms move with them.
  const windDir = shared.uWindDir.value;
  function palmSway(palm, heightFrac, t, out) {
    const ph = palm.x * 0.131 + palm.z * 0.077;
    const wind = shared.uWind.value;
    const gust = 0.6 + 0.4 * Math.sin(t * 0.31 + ph * 0.5);
    const bend = heightFrac * heightFrac * wind * 0.22 * gust;
    const osc = Math.sin(t * 0.85 + ph) * 0.6 + Math.sin(t * 1.7 + ph * 1.7) * 0.25 + 0.35;
    return out.set(windDir.x * bend * osc, 0, windDir.y * bend * osc);
  }
  const trunkAt = (palm, y) => { // world point on the trunk centre at height y above its base, and its height fraction
    const top = palm.curve.getPoint(1).y;
    let lo = 0, hi = 1;
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (palm.curve.getPoint(m).y < y) lo = m; else hi = m; }
    const p = palm.curve.getPoint(lo);
    return { p: new THREE.Vector3(palm.x + p.x, palm.y + p.y, palm.z + p.z), frac: p.y / top };
  };
  const nearestPalm = (x, z) => palms.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b), palms[0]);

  // ================= Hammock between two palms =================
  {
    const pa = nearestPalm(-8.4, 6.2), pb = nearestPalm(DECOR.hammockPalm.x, DECOR.hammockPalm.z);
    const A = trunkAt(pa, 1.45), Bp = trunkAt(pb, 1.45);
    const a = A.p, b = Bp.p;
    const dir = new THREE.Vector3().subVectors(b, a); dir.y = 0;
    const span = dir.length(); dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const hg = new THREE.Group();
    hg.position.copy(a);
    hg.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    group.add(hg);
    // the bed: a striped cloth sling between two spreader bars, cupped across and sagging along
    const L0 = 0.55, L1 = span - 0.55, bedL = L1 - L0, wid = 0.95, sag = 0.62, NX = 24, NZ = 8;
    const pos = [], col = [], idx = [];
    const stripes = [C.coral, C.cream, C.turq, C.cream, C.butter, C.cream, C.coral];
    const yAt = (u) => (b.y - a.y) * (L0 + u * bedL) / span - sag * 4 * u * (1 - u) - 0.1;
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const pinch = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.02) / 0.96))); // gathered at the bars
      for (let j = 0; j <= NZ; j++) {
        const v = j / NZ - 0.5;
        const cup = 0.12 * (1 - 4 * v * v) * pinch;
        pos.push(L0 + u * bedL, yAt(u) - cup, v * wid * pinch);
        const c = new THREE.Color(stripes[Math.min(stripes.length - 1, Math.floor((v + 0.5) * stripes.length))]);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const p0 = i * (NZ + 1) + j; idx.push(p0, p0 + NZ + 1, p0 + 1, p0 + 1, p0 + NZ + 1, p0 + NZ + 2); }
    const bedG = new THREE.BufferGeometry();
    bedG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bedG.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bedG.setIndex(idx);
    bedG.computeVertexNormals();
    const swingPart = new THREE.Group();
    hg.add(swingPart);
    const bed = new THREE.Mesh(bedG, cloth);
    bed.castShadow = bed.receiveShadow = true;
    swingPart.add(bed);
    // spreader bars, cords to the palms, a pillow and fringe
    const hb = new Batch();
    for (const [x, u] of [[L0, 0], [L1, 1]]) {
      const y = yAt(u) + 0.02;
      hb.add(new THREE.CylinderGeometry(0.022, 0.022, wid * 0.62, 8).rotateX(Math.PI / 2), M(x, y, 0), C.woodD);
      const tip = new THREE.Vector3(x < span / 2 ? 0.08 : span - 0.08, (x < span / 2 ? 0 : b.y - a.y) + 0.02, 0);
      for (const s of [-1, -0.33, 0.33, 1]) hb.add(rod(new THREE.Vector3(x, y, s * wid * 0.3), tip, 0.006), null, C.rope);
    }
    hb.add(blob(0.2, 1, 0.08, 3), M(L0 + 0.32, yAt(0.12) - 0.02, 0, 0, 0, 0.25, 0.9, 0.45, 1.4), C.butter);
    for (let k = 0; k < 18; k++) { const u = 0.08 + (k / 17) * 0.84; hb.add(new THREE.BoxGeometry(0.012, 0.09, 0.004), M(L0 + u * bedL, yAt(u) - 0.02, wid * 0.5 * (0.55 + 0.45 * Math.sin(Math.PI * u)) + 0.01), C.cream); }
    const hbm = hb.build(matte);
    swingPart.add(hbm);
    // straps round the trunks
    B.matte.add(new THREE.TorusGeometry(0.19, 0.02, 6, 16).rotateX(Math.PI / 2), M(a.x, a.y + 0.02, a.z), C.rope);
    B.matte.add(new THREE.TorusGeometry(0.17, 0.02, 6, 16).rotateX(Math.PI / 2), M(b.x, b.y + 0.02, b.z), C.rope);
    const axis = dir.clone();
    const sw = new THREE.Vector3();
    animated.push((t, wind) => {
      // a lazy sway about the line between the palms, plus the palms' own sway
      swingPart.rotation.x = 0.06 * Math.sin(t * 0.7) * (0.6 + 0.4 * wind);
      palmSway(pa, A.frac, t, sw);
      hg.position.copy(a).add(sw);
    });
    void axis; void side;
  }

  // ================= Rope swing on the leaning beach palm (east spit) =================
  {
    const palm = nearestPalm(11.5, 5.0);
    const at = trunkAt(palm, Math.min(palm.h * 0.55, 4.6));
    const lean = new THREE.Vector3(at.p.x - palm.x, 0, at.p.z - palm.z);
    if (lean.lengthSq() < 1e-4) lean.set(1, 0, 0);
    lean.normalize();
    const g = new THREE.Group();
    g.position.copy(at.p);
    group.add(g);
    // a short wooden bar lashed to the trunk, sticking out over the sand
    const bar = new Batch();
    const reach = 0.95;
    bar.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean.x * reach, 0.05, lean.z * reach), 0.04, 0.035, 7), null, C.woodD);
    bar.add(new THREE.TorusGeometry(0.17, 0.025, 6, 14).rotateX(Math.PI / 2), M(0, 0, 0), C.rope);
    g.add(bar.build(matte));
    const pivot = new THREE.Group();
    pivot.position.set(lean.x * (reach - 0.05), 0.02, lean.z * (reach - 0.05));
    g.add(pivot);
    const groundY = ground(palm.x + lean.x * reach, palm.z + lean.z * reach);
    const len = at.p.y - groundY - 0.55;
    const perp = new THREE.Vector3(-lean.z, 0, lean.x);
    const sb = new Batch();
    for (const s of [-1, 1]) sb.add(rod(new THREE.Vector3(perp.x * 0.05 * s, 0, perp.z * 0.05 * s), new THREE.Vector3(perp.x * 0.24 * s, -len, perp.z * 0.24 * s), 0.011), null, C.rope);
    sb.add(new THREE.BoxGeometry(0.6, 0.045, 0.24), M(0, -len - 0.02, 0, 0, Math.atan2(perp.x, perp.z) - Math.PI / 2, 0), C.coral);
    const seat = sb.build(matte);
    pivot.add(seat);
    const sw = new THREE.Vector3();
    animated.push((t, wind) => {
      pivot.rotation.set(0.05 * Math.sin(t * 0.9) * (0.5 + 0.5 * wind), 0.06 * Math.sin(t * 0.37), 0.04 * Math.sin(t * 0.9 + 1.2) * wind);
      palmSway(palm, at.frac, t, sw);
      g.position.copy(at.p).add(sw);
    });
  }

  // ================= Bunting (fluttering pennants) =================
  const flagPos = [], flagCol = [], flagPh = [], flagIdx = [];
  function bunting(a, b, sag, n, size = 0.18) {
    B.matte.add(ropeGeo(a, b, sag, 0.006, 24), null, C.cream);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p = new THREE.Vector3().lerpVectors(a, b, t); p.y -= sag * 4 * t * (1 - t);
      const along = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
      const c = new THREE.Color(FLAGS[i % FLAGS.length]);
      const base = flagPos.length / 3;
      const w = size * 0.5, h = size * 1.25;
      for (const [dx, dy, tip] of [[-w, 0, 0], [w, 0, 0], [0, -h, 1]]) {
        flagPos.push(p.x + along.x * dx, p.y + dy, p.z + along.z * dx);
        flagCol.push(c.r, c.g, c.b);
        flagPh.push(i * 1.7 + a.x, tip);
      }
      flagIdx.push(base, base + 1, base + 2);
    }
  }
  // across the porch front (under the eave, in front of the festoon bulbs), in three swags
  {
    const y = Yt - 0.32, z = PZ + 0.06, x0 = HUT.x - W - T + 0.05, x1 = HUT.x + W + T - 0.05;
    for (let s = 0; s < 3; s++) {
      const xa = x0 + ((x1 - x0) * s) / 3, xb = x0 + ((x1 - x0) * (s + 1)) / 3;
      bunting(new THREE.Vector3(xa, y, z), new THREE.Vector3(xb, y, z), 0.2, 9);
    }
  }
  // between two palms, over the garden
  {
    const p1 = nearestPalm(4.9, 1.6), p2 = nearestPalm(11.5, 5.0);
    const a = trunkAt(p1, 2.9).p, b = trunkAt(p2, 2.9).p;
    bunting(a, b, 0.55, 26, 0.22);
    // paper lanterns hanging from the same line
    for (const t of [0.3, 0.5, 0.7]) {
      const p = new THREE.Vector3().lerpVectors(a, b, t); p.y -= 0.55 * 4 * t * (1 - t) + 0.28;
      B.gloss.add(new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.85, 1), M(p.x, p.y, p.z), [C.coral, C.butter, C.pink][Math.round(t * 5) % 3]);
      B.matte.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), M(p.x, p.y + 0.14, p.z), C.woodD);
      B.matte.add(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 4), M(p.x, p.y + 0.22, p.z), C.rope);
      lanternSpots.push(p.clone());
    }
  }
  let flags = null;
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(flagPos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(flagCol, 3));
    g.setAttribute('aFlag', new THREE.Float32BufferAttribute(flagPh, 2));
    g.setIndex(flagIdx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.uTime; sh.uniforms.uWind = shared.uWind; sh.uniforms.uWindDir = shared.uWindDir;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nuniform vec2 uWindDir;\nattribute vec2 aFlag;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float fl = aFlag.y * (0.5 + 0.5 * uWind);
transformed.xz += uWindDir * fl * (0.06 + 0.05 * sin(uTime * 3.1 + aFlag.x));
transformed.y += fl * 0.02 * sin(uTime * 4.3 + aFlag.x * 1.3);`);
    };
    m.customProgramCacheKey = () => 'ls-bunting';
    toonify(m, { rim: 0.6 });
    flags = new THREE.Mesh(g, m);
    flags.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    flags.customDepthMaterial = depth;
    group.add(flags);
  }

  // ================= Wind chimes (porch, west end) =================
  {
    const top = new THREE.Vector3(HUT.x - W + 0.35, Yt - 0.12, PZ - 0.12);
    const g = new THREE.Group();
    g.position.copy(top);
    g.scale.setScalar(1.7); // a touch larger than life, so they read from the beach
    group.add(g);
    const cb = new Batch();
    cb.add(new THREE.CylinderGeometry(0.003, 0.003, 0.2, 4), M(0, -0.1, 0), C.rope);
    cb.add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 14), M(0, -0.2, 0), C.woodL);
    cb.add(new THREE.SphereGeometry(0.035, 10, 8), M(0, -0.42, 0), C.coral); // striker
    cb.add(new THREE.CylinderGeometry(0.002, 0.002, 0.3, 4), M(0, -0.5, 0), C.rope);
    cb.add(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.05, 0.022, 0.045), M(0, -0.66, 0, Math.PI / 2, 0, 0), C.cream); // a shell for a sail
    g.add(cb.build(gloss));
    const tubes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 8).translate(0, -0.5, 0), gloss, 6);
    const tubeCols = [C.turq, C.sky, C.butter, C.pink, C.lilac, C.cream];
    const lens = [0.32, 0.28, 0.25, 0.22, 0.19, 0.17];
    for (let i = 0; i < 6; i++) tubes.setColorAt(i, new THREE.Color(tubeCols[i]));
    tubes.castShadow = true;
    g.add(tubes);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pp = new THREE.Vector3(), ss = new THREE.Vector3();
    animated.push((t, wind) => {
      g.rotation.set(0.05 * Math.sin(t * 1.3) * wind, 0, 0.06 * Math.sin(t * 1.1 + 0.4) * wind);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        e.set(0.12 * Math.sin(t * (2.1 + i * 0.3) + i) * wind, 0, 0.12 * Math.sin(t * (1.7 + i * 0.2) + i * 2) * wind);
        m4.compose(pp.set(Math.cos(a) * 0.055, -0.22, Math.sin(a) * 0.055), q.setFromEuler(e), ss.set(1, lens[i], 1));
        tubes.setMatrixAt(i, m4);
      }
      tubes.instanceMatrix.needsUpdate = true;
    });
  }

  // ================= Mailbox by the path =================
  {
    const { x, z } = DECOR.mailbox, y = ground(x, z);
    B.matte.add(new THREE.BoxGeometry(0.08, 1.0, 0.08), M(x, y + 0.5, z), C.woodD);
    const yaw = -0.5;
    const body = new THREE.Group();
    B.gloss.add(new THREE.BoxGeometry(0.22, 0.16, 0.42), M(x, y + 1.08, z, 0, yaw), C.turq);
    B.gloss.add(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), M(x, y + 1.16, z, 0, yaw), C.turq);
    B.gloss.add(new THREE.BoxGeometry(0.2, 0.22, 0.01), M(x + Math.sin(yaw) * 0.21, y + 1.12, z + Math.cos(yaw) * 0.21, 0, yaw), C.cream);
    B.gloss.add(new THREE.BoxGeometry(0.015, 0.2, 0.03), M(x + Math.cos(yaw) * 0.12, y + 1.2, z - Math.sin(yaw) * 0.12, 0, yaw), C.coral);
    B.gloss.add(new THREE.BoxGeometry(0.015, 0.06, 0.08), M(x + Math.cos(yaw) * 0.12, y + 1.28, z - Math.sin(yaw) * 0.12 + 0.03, 0, yaw), C.coral);
    // a little shell on top, and flowers at the foot
    B.gloss.add(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.04, 0.02, 0.035), M(x, y + 1.27, z, 0, 1), C.pink);
    void body;
    collision.addCircle({ x, z, r: 0.16, bottom: y, top: y + 1.3 });
  }

  // ================= Surfboards leaning on the porch (west of the steps) =================
  function surfboard(x, z, yaw, tilt, len, wid, base, stripe) {
    const g = new THREE.SphereGeometry(1, 24, 12);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const cb = new THREE.Color(base), cs = new THREE.Color(stripe), cw = new THREE.Color(C.cream);
    for (let i = 0; i < p.count; i++) {
      let px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const nose = py > 0 ? 1 - 0.35 * py * py : 1; // pointier nose
      px *= wid / 2 * nose; pz *= 0.035; py *= len / 2;
      p.setXYZ(i, px, py, pz);
      const u = py / (len / 2);
      const c = Math.abs(px) < wid * 0.07 ? cs : (u > 0.62 ? cw : cb);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const y = ground(x, z);
    B.gloss.add(g, M(x, y + (len / 2) * Math.cos(tilt) - 0.04, z, -tilt, yaw, 0));
    B.gloss.add(new THREE.BoxGeometry(0.01, 0.14, 0.12), M(x, y + 0.25, z + 0.06, -tilt, yaw), C.woodD); // fin
    collision.addCircle({ x, z: z - 0.1, r: 0.22, bottom: y, top: y + 1.8 });
  }
  surfboard(HUT.x - 1.75, PZ + 0.42, 0.05, 0.2, 2.05, 0.54, C.cream, C.coral);
  surfboard(HUT.x - 2.35, PZ + 0.38, -0.12, 0.17, 1.75, 0.48, C.turq, C.butter);

  // ================= Beach chairs and an umbrella =================
  {
    const { x: cx, z: cz } = DECOR.chairs;
    const face = 0.25; // a little toward the south-west sea
    function chair(x, z, yaw, cols) {
      const y = ground(x, z);
      const R = (lx, ly, lz) => { const c = Math.cos(yaw), s = Math.sin(yaw); return new THREE.Vector3(x + lx * c + lz * s, y + ly, z - lx * s + lz * c); };
      for (const s of [-1, 1]) {
        B.matte.add(rod(R(s * 0.3, 0, -0.45), R(s * 0.3, 0.85, -0.7), 0.022), null, C.woodL); // back rail
        B.matte.add(rod(R(s * 0.3, 0, 0.55), R(s * 0.3, 0.4, -0.1), 0.022), null, C.woodL);    // front leg
        B.matte.add(rod(R(s * 0.3, 0.36, 0.55), R(s * 0.3, 0.3, -0.5), 0.02), null, C.woodL);
      }
      // sling: a striped cloth hanging from the top bar to the front bar
      const NS = 10, NW = 6, pos = [], col = [], idx = [];
      const a0 = R(0, 0.82, -0.68), a1 = R(0, 0.36, 0.52);
      for (let i = 0; i <= NS; i++) {
        const t = i / NS;
        const p = new THREE.Vector3().lerpVectors(a0, a1, t); p.y -= 0.18 * Math.sin(Math.PI * t);
        for (let j = 0; j <= NW; j++) {
          const v = j / NW - 0.5;
          const off = R(v * 0.56, 0, 0).sub(R(0, 0, 0));
          pos.push(p.x + off.x, p.y, p.z + off.z);
          const c = new THREE.Color(cols[Math.floor((v + 0.5) * 5.999) % cols.length]);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NW; j++) { const p0 = i * (NW + 1) + j; idx.push(p0, p0 + NW + 1, p0 + 1, p0 + 1, p0 + NW + 1, p0 + NW + 2); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      B.cloth.add(g);
      B.matte.add(new THREE.CylinderGeometry(0.02, 0.02, 0.64, 6).rotateZ(Math.PI / 2), M(a0.x, a0.y, a0.z, 0, yaw), C.woodL);
      B.matte.add(new THREE.CylinderGeometry(0.02, 0.02, 0.64, 6).rotateZ(Math.PI / 2), M(a1.x, a1.y, a1.z, 0, yaw), C.woodL);
      collision.addCircle({ x, z, r: 0.5, bottom: y, top: y + 0.85 });
    }
    chair(cx - 0.55, cz, face, [C.coral, C.cream]);
    chair(cx + 0.75, cz + 0.15, face - 0.15, [C.turq, C.cream]);
    // umbrella
    const ux = cx + 0.1, uz = cz - 0.75, uy = ground(ux, uz);
    B.matte.add(new THREE.CylinderGeometry(0.022, 0.022, 2.3, 8), M(ux, uy + 1.15, uz, 0.12, 0, 0.06), C.white);
    const tipP = new THREE.Vector3(ux + 0.07, uy + 2.28, uz + 0.14);
    const panels = 10;
    for (let i = 0; i < panels; i++) {
      const a0 = (i / panels) * Math.PI * 2, a1 = ((i + 1) / panels) * Math.PI * 2;
      const rr = 1.25, dy = -0.42;
      const geo = new THREE.BufferGeometry();
      const pts = [];
      const S = 4;
      for (let k = 0; k <= S; k++) {
        const f = k / S;
        for (const a of [a0, a1]) pts.push(Math.cos(a) * rr * f, dy * f - 0.08 * Math.sin(Math.PI * f) * -1 * 0, Math.sin(a) * rr * f);
      }
      const ix = [];
      for (let k = 0; k < S; k++) { const p0 = k * 2; ix.push(p0, p0 + 2, p0 + 1, p0 + 1, p0 + 2, p0 + 3); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.setIndex(ix); geo.computeVertexNormals();
      B.cloth.add(geo, M(tipP.x, tipP.y, tipP.z, 0.12, 0, 0.06), i % 2 ? C.cream : C.coral);
    }
    B.gloss.add(new THREE.SphereGeometry(0.05, 10, 8), M(tipP.x, tipP.y + 0.03, tipP.z), C.coral);
    collision.addCircle({ x: ux, z: uz, r: 0.1, bottom: uy, top: uy + 2.3 });
    // a towel on the sand, a beach ball, a little cooler
    const ty = ground(cx - 0.2, cz + 1.25);
    const towel = new THREE.PlaneGeometry(0.75, 1.5, 1, 6).rotateX(-Math.PI / 2);
    { const p = towel.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const c = new THREE.Color([C.sky, C.cream, C.sky, C.butter, C.sky, C.cream, C.sky][Math.round((p.getZ(i) / 1.5 + 0.5) * 6)]); col.set([c.r, c.g, c.b], i * 3); } towel.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    B.cloth.add(towel, M(cx - 0.2, ty + 0.012, cz + 1.25, 0, 0.5), 0xffffff);
    const ball = new THREE.SphereGeometry(0.17, 18, 12);
    { const p = ball.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const c = new THREE.Color(Math.abs(p.getY(i)) > 0.15 ? C.white : [C.coral, C.white, C.butter, C.white, C.turq, C.white][Math.floor(((a + Math.PI) / (Math.PI * 2)) * 6) % 6]); col.set([c.r, c.g, c.b], i * 3); } ball.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    B.gloss.add(ball, M(cx + 1.45, ground(cx + 1.45, cz + 0.95) + 0.16, cz + 0.95, 0.3, 0, 0.4));
    B.gloss.add(new THREE.BoxGeometry(0.42, 0.3, 0.3), M(cx - 1.35, ground(cx - 1.35, cz - 0.2) + 0.15, cz - 0.2, 0, 0.3), C.sky);
    B.gloss.add(new THREE.BoxGeometry(0.44, 0.06, 0.32), M(cx - 1.35, ground(cx - 1.35, cz - 0.2) + 0.32, cz - 0.2, 0, 0.3), C.white);
    collision.addCircle({ x: cx - 1.35, z: cz - 0.2, r: 0.25, bottom: 0, top: 2 });
    // a hurricane lantern on the sand by the chairs
    const lx = cx + 1.25, lz = cz - 0.35, ly = ground(lx, lz);
    B.matte.add(new THREE.CylinderGeometry(0.08, 0.09, 0.04, 10), M(lx, ly + 0.02, lz), C.woodD);
    B.gloss.add(new THREE.CylinderGeometry(0.065, 0.065, 0.2, 12), M(lx, ly + 0.14, lz), C.cream);
    B.matte.add(new THREE.ConeGeometry(0.09, 0.07, 10), M(lx, ly + 0.28, lz), C.woodD);
    B.matte.add(new THREE.TorusGeometry(0.04, 0.006, 5, 10, Math.PI), M(lx, ly + 0.32, lz), C.woodD);
    lanternSpots.push(new THREE.Vector3(lx, ly + 0.14, lz));
  }

  // ================= Flower garden with a white picket fence =================
  let gardenFlowers = null;
  const gardenU = { uPlayer: { value: new THREE.Vector3(999, 0, 999) } };
  {
    const G = DECOR.garden, c = Math.cos(G.yaw), s = Math.sin(G.yaw);
    const L = (lx, lz) => [G.x + lx * c + lz * s, G.z - lx * s + lz * c];
    const yb = ground(G.x, G.z);
    // soil bed
    const soil = new THREE.CylinderGeometry(1, 1, 0.12, 24);
    B.matte.add(soil, M(G.x, yb - 0.02, G.z, 0, -G.yaw, 0, G.w / 2 - 0.08, 1, G.d / 2 - 0.08), 0x6a4a30);
    // pickets along the four sides, a gap for a gate on the side facing the hut (west)
    const picket = new THREE.BufferGeometry();
    {
      const sh = new THREE.Shape();
      sh.moveTo(-0.035, 0); sh.lineTo(0.035, 0); sh.lineTo(0.035, 0.5); sh.lineTo(0, 0.56); sh.lineTo(-0.035, 0.5); sh.lineTo(-0.035, 0);
      picket.copy(new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011));
    }
    const hw = G.w / 2, hd = G.d / 2;
    const sides = [[[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]]];
    sides.forEach(([[ax, az], [bx, bz]], si) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 0.13);
      const yaw = Math.atan2(-(bz - az), bx - ax) - G.yaw;
      for (let i = 0; i <= n; i++) {
        const t = i / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t;
        if (si === 3 && Math.abs(lz) < 0.3) continue; // gate gap
        const [x, z] = L(lx, lz);
        B.matte.add(picket, M(x, ground(x, z) - 0.04, z, 0, yaw, (rand() - 0.5) * 0.04), C.white);
      }
      // rails (the west side leaves the gate open in the middle)
      const g0 = (hd - 0.3) / (2 * hd), g1 = (hd + 0.3) / (2 * hd);
      const segs = si === 3 ? [[0, g0], [g1, 1]] : [[0, 1]];
      for (const ry of [0.16, 0.38]) for (const [u0, u1] of segs) {
        const [x0, z0] = L(ax + (bx - ax) * u0, az + (bz - az) * u0), [x1, z1] = L(ax + (bx - ax) * u1, az + (bz - az) * u1);
        B.matte.add(rod(new THREE.Vector3(x0, yb + ry, z0), new THREE.Vector3(x1, yb + ry, z1), 0.016, 0.016, 4), null, C.white);
      }
    });
    // fence colliders (one thin box per side, rotated sides approximated by circles along them)
    for (const [[ax, az], [bx, bz]] of sides) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.3);
      for (let i = 0; i <= n; i++) {
        const t = i / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t;
        if (ax === -hw && bx === -hw && Math.abs(lz) < 0.45) continue;
        const [x, z] = L(lx, lz);
        collision.addCircle({ x, z, r: 0.12, bottom: yb - 0.2, top: yb + 0.6 });
      }
    }
    // a watering can and a little stone path to the gate
    const [wx, wz] = L(-hw - 0.35, hd - 0.1);
    B.gloss.add(new THREE.CylinderGeometry(0.1, 0.11, 0.2, 14), M(wx, ground(wx, wz) + 0.1, wz), C.sky);
    B.gloss.add(new THREE.CylinderGeometry(0.012, 0.02, 0.24, 8), M(wx + 0.12, ground(wx, wz) + 0.16, wz, 0, 0, -0.9), C.sky);
    B.gloss.add(new THREE.TorusGeometry(0.07, 0.012, 6, 12, Math.PI), M(wx, ground(wx, wz) + 0.2, wz, 0, Math.PI / 2, 0), C.sky);
    for (let i = 0; i < 4; i++) { const [x, z] = L(-hw - 0.3 - i * 0.42, (rand() - 0.5) * 0.15); B.matte.add(blob(0.15, 1, 0.12, i), M(x, ground(x, z) - 0.025, z, 0, rand() * 3, 0, 1, 0.28, 0.8), 0xc8bca8); }
    // flowers: instanced, they lean away from you and open up and brighten as you pass
    const flower = [];
    {
      const stem = new THREE.CylinderGeometry(0.008, 0.01, 1, 5).translate(0, 0.5, 0);
      flower.push([stem, 0]);
      for (let k = 0; k < 6; k++) {
        const pet = new THREE.SphereGeometry(1, 8, 5).scale(0.055, 0.012, 0.03).translate(0.05, 0, 0).rotateZ(0.35).rotateY((k / 6) * Math.PI * 2).translate(0, 1, 0);
        flower.push([pet, 1]);
      }
      flower.push([new THREE.SphereGeometry(0.03, 8, 6).translate(0, 1.01, 0), 2]);
      flower.push([new THREE.SphereGeometry(1, 6, 4).scale(0.06, 0.012, 0.025).translate(0.05, 0, 0).rotateZ(-0.3).translate(0, 0.45, 0), 3]);
    }
    const parts = flower.map(([g, k]) => { const gg = g.index ? g.toNonIndexed() : g; const a = new Float32Array(gg.attributes.position.count).fill(k); gg.setAttribute('aPart', new THREE.BufferAttribute(a, 1)); gg.deleteAttribute('uv'); return gg; });
    const fgeo = mergeGeometries(parts);
    const fmat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
    fmat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uPlayer: gardenU.uPlayer });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nuniform vec3 uPlayer;\nattribute float aPart;\nvarying float vPart;\nvarying float vNear;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vPart = aPart;
vec3 fBase = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
float fNear = 1.0 - smoothstep(0.6, 3.2, distance(fBase.xz, uPlayer.xz));
vNear = fNear;
// petals open up as you come close
if (aPart > 0.5 && aPart < 1.5) { transformed.xz *= mix(0.8, 1.25, fNear); transformed.y = mix(1.0 + (transformed.y - 1.0) * 0.7 + 0.015, transformed.y, fNear); }
float hgt = clamp(position.y, 0.0, 1.0);
float sway = sin(uTime * 1.6 + fBase.x * 3.1 + fBase.z * 2.3) * 0.05 * uWind * hgt * hgt;
transformed.x += sway;
// lean away from the walker
vec2 away = fBase.xz - uPlayer.xz; float dd = length(away) + 1e-4;
float push = (1.0 - smoothstep(0.15, 0.9, dd)) * hgt * hgt * 0.35;
vec3 aw = vec3(away.x / dd, 0.0, away.y / dd) * mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
transformed.xz += aw.xz / max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-4) * push;
transformed.y -= push * 0.3;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPart;\nvarying float vNear;')
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 petal = diffuseColor.rgb;
#ifdef USE_INSTANCING_COLOR
petal = vColor;
#endif
diffuseColor.rgb = vPart < 0.5 || vPart > 2.5 ? vec3(0.22, 0.48, 0.16) : (vPart < 1.5 ? petal * (1.0 + 0.35 * vNear) : vec3(1.0, 0.82, 0.3));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += (vPart > 0.5 && vPart < 1.5 ? diffuseColor.rgb * 0.12 * vNear : vec3(0.0));`);
    };
    fmat.customProgramCacheKey = () => 'ls-garden-flower';
    toonify(fmat, { rim: 0.6 });
    const NF = 130; // (Low draws the first 60%, set at runtime below)
    gardenFlowers = new THREE.InstancedMesh(fgeo, fmat, NF);
    const pal = [0xff6f8e, 0xffb347, 0xfff1a8, 0xff8fc8, 0xc8a0ff, 0xff5a5a, 0xffffff, 0x8fd0ff];
    const col = new THREE.Color();
    for (let i = 0; i < NF; i++) {
      const lx = (rand() - 0.5) * (G.w - 0.35), lz = (rand() - 0.5) * (G.d - 0.35);
      const [x, z] = L(lx, lz);
      const h = 0.45 + rand() * 0.4 + (Math.abs(lz) < 0.3 ? 0.15 : 0);
      const sc = 1.3 + rand() * 0.6;
      gardenFlowers.setMatrixAt(i, M(x, ground(x, z) + 0.03, z, (rand() - 0.5) * 0.25, rand() * 6.28, (rand() - 0.5) * 0.25, sc, h, sc));
      // drifts of colour
      const drift = Math.floor((lx / G.w + 0.5) * 4 + (lz > 0 ? 4 : 0)) % pal.length;
      gardenFlowers.setColorAt(i, col.set(pal[(drift + (rand() < 0.2 ? 1 : 0)) % pal.length]));
    }
    gardenFlowers.castShadow = true;
    gardenFlowers.receiveShadow = true;
    gardenFlowers.computeBoundingSphere();
    group.add(gardenFlowers);
    const fq = () => { gardenFlowers.count = Math.round(NF * (QUALITY.level === 'low' ? 0.6 : 1)); };
    fq();
    onQualityChange(fq);
    // leafy blobs at the corners of the bed, inside the fence
    for (const [lx, lz] of [[-hw + 0.3, -hd + 0.28], [hw - 0.3, hd - 0.28], [hw - 0.35, -hd + 0.3]]) {
      const [x, z] = L(lx, lz);
      B.matte.add(blob(0.28, 2, 0.2, lx * 7, 0.5), M(x, yb + 0.18, z, 0, rand() * 3, 0, 1, 0.85, 1), C.leaf);
    }
  }

  // ================= Sandcastle by the water =================
  {
    const { x, z } = DECOR.sandcastle, y = ground(x, z);
    const sand = C.sand, sandD = 0xc9a26e;
    B.matte.add(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 18), M(x, y + 0.06, z), sand);
    B.matte.add(new THREE.TorusGeometry(0.58, 0.05, 6, 28).rotateX(Math.PI / 2).scale(1, 0.5, 1), M(x, y + 0.03, z), sandD); // moat rim
    B.matte.add(new THREE.BoxGeometry(0.42, 0.2, 0.42), M(x, y + 0.24, z, 0, 0.3), sand);
    for (let i = 0; i < 4; i++) {
      const a = 0.3 + (i / 4) * Math.PI * 2 + Math.PI / 4, tx = x + Math.cos(a) * 0.3, tz = z + Math.sin(a) * 0.3;
      B.matte.add(new THREE.CylinderGeometry(0.075, 0.09, 0.34, 10), M(tx, y + 0.27, tz), sand);
      for (let k = 0; k < 5; k++) { const b = (k / 5) * Math.PI * 2; B.matte.add(new THREE.BoxGeometry(0.035, 0.04, 0.03), M(tx + Math.cos(b) * 0.06, y + 0.46, tz + Math.sin(b) * 0.06, 0, -b), sand); }
    }
    B.matte.add(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 12), M(x, y + 0.47, z), sand);
    B.matte.add(new THREE.ConeGeometry(0.13, 0.2, 12), M(x, y + 0.7, z), sandD);
    B.matte.add(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4), M(x, y + 0.88, z), C.woodD);
    B.cloth.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.1, -0.035, 0, 0, -0.07, 0], 3)), M(x, y + 0.98, z, 0, 0.6), C.pink);
    // bucket and spade
    B.gloss.add(lathe([[0, 0], [0.09, 0], [0.11, 0.18], [0.1, 0.18], [0.085, 0.015], [0, 0.015]], 16), M(x + 0.75, y + 0.01, z + 0.2, 0, 0, 1.4), C.turq);
    B.gloss.add(new THREE.BoxGeometry(0.1, 0.01, 0.14), M(x - 0.68, y + 0.03, z + 0.3, 0.1, 0.7), C.coral);
    B.gloss.add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), M(x - 0.6, y + 0.05, z + 0.12, Math.PI / 2 - 0.1, 0.7), C.coral);
    // shells set into the walls
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; B.gloss.add(new THREE.SphereGeometry(0.022, 8, 5), M(x + Math.cos(a) * 0.44, y + 0.1, z + Math.sin(a) * 0.44, 0, 0, 0, 1, 0.5, 1), [C.pink, C.cream, C.coral][k % 3]); }
    collision.addCircle({ x, z, r: 0.5, bottom: y - 0.2, top: y + 0.9 });
  }

  // ================= Tide pool: rocks round a little pool of clear water, starfish and shells =================
  {
    const { x, z } = DECOR.tidePool;
    const y = Math.max(ground(x, z), 0.05);
    const R = 0.95;
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rand() * 0.2, rr = R + rand() * 0.15;
      const s = 0.22 + rand() * 0.2;
      const rx = x + Math.cos(a) * rr, rz = z + Math.sin(a) * rr;
      B.matte.add(blob(s, 3, 0.25, i * 3.1, 0.6), M(rx, Math.max(ground(rx, rz), y - 0.1) + s * 0.25, rz, 0, rand() * 6, 0, 1.2, 0.7, 1), [0x8f8478, 0x7d7266, 0x9c8e7e][i % 3]);
      if (rand() < 0.6) B.matte.add(blob(s * 0.75, 2, 0.3, i, 0.4), M(rx, Math.max(ground(rx, rz), y - 0.1) + s * 0.52, rz, 0, 0, 0, 1.25, 0.32, 1.05), 0x6aa04a); // moss
      if (s > 0.3) collision.addCircle({ x: rx, z: rz, r: s * 0.8, bottom: y - 0.5, top: y + s });
    }
    // pool floor (a shallow sandy dish) with starfish, shells and anemones
    B.matte.add(new THREE.CylinderGeometry(R, R * 0.8, 0.08, 24), M(x, y + 0.02, z), 0xe0c898);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.4 : 1; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    for (const [dx, dz, s, c] of [[0.2, 0.15, 0.14, 0xf07a4a], [-0.35, -0.2, 0.11, 0xb070d0], [0.1, -0.4, 0.1, 0xf4b040], [-0.1, 0.45, 0.12, 0xe85a6a], [0.45, -0.05, 0.09, 0xf6c040]]) B.gloss.add(starGeo, M(x + dx, y + 0.07, z + dz, 0, rand() * 6, 0, s, s * 0.5, s), c);
    for (let k = 0; k < 9; k++) { const a = rand() * 6.28, r = rand() * 0.65; B.gloss.add(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.035, 0.02, 0.03), M(x + Math.cos(a) * r, y + 0.065, z + Math.sin(a) * r, 0, rand() * 6), [0xfbe8da, 0xf4c8b0, 0xffe2ea][k % 3]); }
    for (let k = 0; k < 4; k++) { const a = rand() * 6.28, r = 0.3 + rand() * 0.4; const ax = x + Math.cos(a) * r, az = z + Math.sin(a) * r; for (let q = 0; q < 7; q++) B.gloss.add(new THREE.CylinderGeometry(0.006, 0.01, 0.08, 4), M(ax, y + 0.1, az, Math.cos(q) * 0.5, 0, Math.sin(q * 1.7) * 0.5), 0xff8ab0); }
    // the water: clear, faintly teal, glassy (reflects the sky), with a slow ripple
    const wm = new THREE.MeshStandardMaterial({ color: 0x4fd0d0, transparent: true, opacity: 0.5, roughness: 0.04, metalness: 0.1, depthWrite: false });
    const water = new THREE.Mesh(new THREE.CircleGeometry(R * 0.95, 32).rotateX(-Math.PI / 2), wm);
    water.position.set(x, y + 0.16, z);
    water.renderOrder = 3;
    group.add(water);
    animated.push((t) => { water.position.y = y + 0.16 + 0.006 * Math.sin(t * 0.8); });
  }

  // ================= Pier: a bench at the end, buoys and a fishing net =================
  {
    const px = PIER.x, z1 = PIER.z1, top = PIER.deckY, hw = PIER.width / 2;
    // bench across the pier end, facing the open sea (the Stroll's pause spot stays free in front of it)
    const bz = z1 - 0.32, bw = 1.1;
    for (const s of [-1, 1]) {
      B.matte.add(new THREE.BoxGeometry(0.06, 0.42, 0.06), M(px + s * (bw / 2 - 0.08), top + 0.21, bz + 0.12), C.woodD);
      B.matte.add(new THREE.BoxGeometry(0.06, 0.82, 0.06), M(px + s * (bw / 2 - 0.08), top + 0.41, bz - 0.14, -0.12), C.woodD);
      B.matte.add(new THREE.BoxGeometry(0.06, 0.05, 0.42), M(px + s * (bw / 2 - 0.08), top + 0.62, bz, 0), C.woodD);
    }
    for (let i = 0; i < 4; i++) B.matte.add(new THREE.BoxGeometry(bw, 0.035, 0.08), M(px, top + 0.43, bz - 0.12 + i * 0.09), C.woodL);
    for (let i = 0; i < 3; i++) B.matte.add(new THREE.BoxGeometry(bw, 0.07, 0.025), M(px, top + 0.58 + i * 0.12, bz - 0.17 - i * 0.015, -0.12), C.woodL);
    B.cloth.add(blob(0.16, 1, 0.1, 9), M(px + 0.25, top + 0.5, bz - 0.02, 0, 0.3, 0, 1.1, 0.35, 0.9), C.turq); // a cushion
    collision.addBox({ minX: px - bw / 2, maxX: px + bw / 2, minZ: bz - 0.22, maxZ: bz + 0.2, bottom: top, top: top + 0.9 });
    // fishing net (a diamond mesh texture)
    const netTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'); g.strokeStyle = '#ffffff'; g.lineWidth = 3;
      for (let i = -128; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
    })();
    const netMat = toonify(new THREE.MeshStandardMaterial({ color: 0x5f8c7c, map: netTex, alphaMap: netTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), { rim: 0.4 });
    // a pile of fishing net with floats, near the pier end on the west side: loose netting over a dark heap
    const nz = z1 - 2.6, nx = px - hw + 0.28;
    B.matte.add(blob(0.24, 2, 0.3, 21, 0.4), M(nx, top + 0.03, nz, 0, 0.4, 0, 1.0, 0.3, 1.4), 0x2f4a42);
    for (const [k, sc] of [[0, 1.0], [1, 0.85]]) {
      const heap = new THREE.Mesh(blob(0.3, 3, 0.4, 30 + k * 7, 0, false), netMat);
      heap.geometry.deleteAttribute('color');
      heap.position.set(nx + k * 0.05, top + 0.05 + k * 0.04, nz - k * 0.15);
      heap.scale.set(1.15 * sc, 0.4 * sc, 1.5 * sc);
      heap.rotation.y = 0.4 + k;
      heap.castShadow = true;
      group.add(heap);
    }
    for (let k = 0; k < 6; k++) B.gloss.add(new THREE.SphereGeometry(0.045, 10, 8), M(nx + (rand() - 0.5) * 0.45, top + 0.13 + rand() * 0.05, nz + (rand() - 0.5) * 0.7), k % 2 ? C.coral : C.butter);
    collision.addCircle({ x: nx, z: nz, r: 0.28, bottom: top, top: top + 0.3 });
    const ng = new THREE.PlaneGeometry(1.2, 1.1, 10, 10);
    { const p = ng.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i) + 0.55; const over = Math.max(0, 0.45 - v); p.setXYZ(i, -0.05 - Math.min(v, 0.45) * 0.0 + (v > 0.45 ? 0 : 0), 0, u); const yy = v > 0.45 ? 0.02 : -over * 1.0; const xx = v > 0.45 ? (v - 0.45) * 1.0 : 0; p.setXYZ(i, xx + 0.03 * Math.sin(u * 9), yy + 0.02 * Math.sin(u * 7 + v * 5), u + 0.04 * Math.sin(v * 8)); } ng.computeVertexNormals(); }
    const net = new THREE.Mesh(ng, netMat);
    net.position.set(px + hw + 0.02, top + 0.01, z1 - 5.2);
    net.rotation.y = Math.PI;
    net.castShadow = true;
    group.add(net);
    // buoys hanging on the end posts
    for (const [s, c] of [[-1, C.coral], [1, C.butter]]) {
      const bx = px + s * (hw + 0.12), by = top + 0.45, bzz = z1 - 0.1;
      B.gloss.add(new THREE.SphereGeometry(0.11, 14, 10), M(bx + s * 0.04, by, bzz + 0.12), c);
      B.gloss.add(new THREE.CylinderGeometry(0.113, 0.113, 0.05, 14), M(bx + s * 0.04, by, bzz + 0.12), C.white);
      B.matte.add(new THREE.CylinderGeometry(0.006, 0.006, 0.35, 4), M(bx + s * 0.02, by + 0.25, bzz + 0.06, 0.3), C.rope);
    }
    // a coil of rope and a crate of shells on the deck
    B.matte.add(new THREE.TorusGeometry(0.13, 0.03, 6, 16).rotateX(Math.PI / 2), M(px + hw - 0.22, top + 0.03, z1 - 4.0), C.rope);
    B.matte.add(new THREE.TorusGeometry(0.09, 0.03, 6, 14).rotateX(Math.PI / 2), M(px + hw - 0.22, top + 0.08, z1 - 4.0), C.rope);
    for (let k = 0; k < 4; k++) B.matte.add(new THREE.BoxGeometry(0.4, 0.04, 0.3), M(px - hw + 0.25, top + 0.03 + k * 0.055, z1 - 4.4, 0, 0.1), k % 2 ? C.woodL : C.wood);
    for (let k = 0; k < 5; k++) B.gloss.add(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.045, 0.025, 0.04), M(px - hw + 0.15 + (k % 3) * 0.1, top + 0.2, z1 - 4.48 + Math.floor(k / 3) * 0.12, 0, k), [0xfbe8da, 0xf4c8b0, 0xffe2ea][k % 3]);
    collision.addCircle({ x: px - hw + 0.25, z: z1 - 4.4, r: 0.22, bottom: top, top: top + 0.3 });
  }
  // marker buoys floating in the lagoon (bob with the water)
  const floaters = [];
  {
    const geo = new Batch();
    geo.add(new THREE.SphereGeometry(0.22, 14, 10).scale(1, 0.8, 1), null, C.coral);
    geo.add(new THREE.CylinderGeometry(0.225, 0.225, 0.08, 14), M(0, 0.05, 0), C.white);
    geo.add(new THREE.CylinderGeometry(0.03, 0.04, 0.5, 8), M(0, 0.35, 0), C.white);
    geo.add(new THREE.ConeGeometry(0.08, 0.14, 8), M(0, 0.66, 0), C.coral);
    const mesh = geo.build(gloss);
    for (const [x, z] of [[PIER.x + 6.5, PIER.z1 + 2.5], [PIER.x - 5.5, PIER.z1 - 1.5], [PIER.x + 2.5, PIER.z1 + 9]]) {
      const m = mesh.clone();
      m.position.set(x, 0, z);
      group.add(m);
      floaters.push(m);
    }
  }

  // ================= Potted plants on the porch by the steps =================
  {
    const pot = lathe([[0, 0], [0.1, 0], [0.13, 0.22], [0.15, 0.24], [0.15, 0.27], [0.13, 0.27], [0, 0.25]], 16);
    // world x: by the door on the porch, one on the lower step, and the porch's two front corners
    const spots = [[HUT.x + HUT.door.x0 - 0.3, F, PZ - 0.25, 1], [HUT.x + HUT.door.x1 + 0.3, F, PZ - 0.25, 0.9], [HUT.x + HUT.door.x0 - 0.02, F - 0.4, PZ + 0.45, 0.65], [HUT.x + W - 0.35, F, PZ - 0.3, 1.2], [HUT.x - W + 0.9, F, PZ - 0.25, 0.8]];
    spots.forEach(([x, y, z, s], i) => {
      B.gloss.add(pot, M(x, y, z, 0, 0, 0, s), [C.terracotta, C.turq, C.cream, C.terracotta, C.butter][i]);
      for (let k = 0; k < 4; k++) B.matte.add(blob(0.13 * s, 1, 0.2, i * 5 + k, 0.5), M(x + (rand() - 0.5) * 0.12 * s, y + (0.3 + rand() * 0.12) * s, z + (rand() - 0.5) * 0.12 * s), k % 2 ? C.leaf : C.leafL);
      const fc = [C.coral, C.pink, C.butter, C.lilac, C.cream][i];
      for (let k = 0; k < 7; k++) B.gloss.add(new THREE.SphereGeometry(0.03 * s, 8, 6), M(x + (rand() - 0.5) * 0.26 * s, y + (0.36 + rand() * 0.14) * s, z + (rand() - 0.5) * 0.26 * s), fc);
    });
  }

  // ================= "Little Shore" sign at the start of the pier =================
  {
    const { x, z } = DECOR.sign, y = ground(x, z);
    const yaw = -2.45; // the painted face turned toward the path from the hut
    B.matte.add(new THREE.CylinderGeometry(0.045, 0.055, 1.6, 8), M(x, y + 0.8, z), C.woodD);
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, '#d8a46e'); grd.addColorStop(1, '#b07a48');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 160);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(90,50,20,${0.06 + Math.random() * 0.08})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const yy = Math.random() * 160; g.moveTo(0, yy); g.bezierCurveTo(170, yy + 6, 340, yy - 6, 512, yy + 3); g.stroke(); }
    g.fillStyle = 'rgba(60,30,10,.25)'; g.font = 'italic 300 76px "IBM Plex Serif", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('Little Shore', 259, 84);
    g.fillStyle = '#fff6e6'; g.fillText('Little Shore', 256, 80);
    g.fillStyle = '#f6a8b8'; g.beginPath(); g.arc(46, 80, 9, 0, 7); g.fill(); g.beginPath(); g.arc(466, 80, 9, 0, 7); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const fm = toonify(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), { rim: 0.5 });
    const em = toonify(new THREE.MeshStandardMaterial({ color: 0xb07a48, roughness: 0.85 }), { rim: 0.5 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 0.045), [em, em, em, em, fm, fm]);
    board.position.set(x, y + 1.32, z);
    board.rotation.y = yaw;
    board.castShadow = board.receiveShadow = true;
    group.add(board);
    // a small arrow plank pointing to the pier, and a starfish on the post
    B.matte.add(new THREE.BoxGeometry(0.55, 0.12, 0.035), M(x, y + 1.0, z, 0, yaw + 0.5, 0.06), C.woodL);
    B.matte.add(new THREE.ConeGeometry(0.08, 0.14, 3).rotateZ(-Math.PI / 2), M(x + Math.cos(yaw + 0.5) * 0.33, y + 1.0, z - Math.sin(yaw + 0.5) * 0.33, 0, yaw + 0.5, 0, 1, 1, 0.3), C.woodL);
    const sf = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.035 : 0.08; sf[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    B.gloss.add(new THREE.ExtrudeGeometry(sf, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 }), M(x + Math.sin(yaw) * 0.05, y + 0.7, z + Math.cos(yaw) * 0.05, 0, yaw), 0xf08a4a);
    collision.addCircle({ x, z, r: 0.1, bottom: y, top: y + 1.6 });
  }

  // ---------- build ----------
  for (const [k, m] of [['matte', matte], ['gloss', gloss], ['cloth', cloth]]) {
    const mesh = B[k].build(m);
    if (mesh) group.add(mesh);
  }
  // lantern glows (evening)
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), lanternMat, lanternSpots.length);
  lanternSpots.forEach((p, i) => lamps.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  group.add(lamps);
  const glow = createGlow(lanternSpots, { size: 1.2, color: new THREE.Color(1, 0.6, 0.3), flicker: 0.5 });
  group.add(glow.points);

  return {
    group,
    // lamps: 0..1 evening lamp level; player: Vector3 (feet); cam/viewPx/fov for the glows
    update(t, { lamps: L = 0, player, viewPx, fov }) {
      const wind = shared.uWind.value;
      for (const fn of animated) fn(t, wind);
      if (player) gardenU.uPlayer.value.copy(player);
      for (const f of floaters) {
        f.position.y = getWaterHeight(f.position.x, f.position.z) - 0.05;
        f.rotation.set(0.12 * Math.sin(t * 1.1 + f.position.x), 0, 0.1 * Math.sin(t * 0.9 + f.position.z));
      }
      lanternMat.color.setRGB(1, 0.72, 0.42).multiplyScalar(0.3 + 4 * L);
      glow.update(t, 0.5 * L, viewPx, fov);
    },
  };
}
