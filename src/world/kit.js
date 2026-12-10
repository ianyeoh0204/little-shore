// Geometry kit: collects boxes / prisms / arbitrary geometries into per-material buckets and merges
// each bucket into a single mesh (few draw calls). Boxes get world-planar UVs in metres so wood and
// siding textures line up across pieces; `uvScale` (metres per texture tile) and `uvRotate` per bucket.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class Kit {
  constructor() {
    this.buckets = new Map();
    this.uvScale = new Map();
    this.uvRotate = new Set();
  }

  _bucket(key) {
    if (!this.buckets.has(key)) this.buckets.set(key, { pos: [], nor: [], uv: [], idx: [] });
    return this.buckets.get(key);
  }

  // Planar UV for a point with face normal axis.
  _uv(key, p, n) {
    const s = this.uvScale.get(key) ?? 1;
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u, v;
    if (ay >= ax && ay >= az) { u = p.x; v = n.y > 0 ? -p.z : p.z; }
    else if (ax >= az) { u = n.x > 0 ? -p.z : p.z; v = p.y; }
    else { u = n.z > 0 ? p.x : -p.x; v = p.y; }
    if (this.uvRotate.has(key)) [u, v] = [v, u];
    return [u / s, v / s];
  }

  // Polygon (3 or 4 points, local coords) with desired outward normal (local); `m` transforms to world.
  poly(key, pts, normal, m = null) {
    const B = this._bucket(key);
    const base = B.pos.length / 3;
    _n.copy(normal).normalize();
    // UVs from local coordinates (so rotated pieces keep their grain)
    const uvs = pts.map((p) => this._uv(key, _v.set(...p), _n));
    let world = pts.map((p) => new THREE.Vector3(...p));
    const wn = _n.clone();
    if (m) {
      world = world.map((p) => p.applyMatrix4(m));
      _nm.getNormalMatrix(m);
      wn.applyMatrix3(_nm).normalize();
    }
    // winding: make the geometric normal agree with the desired one
    _a.subVectors(world[1], world[0]);
    _b.subVectors(world[2], world[0]);
    _c.crossVectors(_a, _b);
    let order = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    if (_c.dot(wn) < 0) order = pts.length === 4 ? [0, 2, 1, 0, 3, 2] : [0, 2, 1];
    for (let i = 0; i < world.length; i++) {
      B.pos.push(world[i].x, world[i].y, world[i].z);
      B.nor.push(wn.x, wn.y, wn.z);
      B.uv.push(uvs[i][0], uvs[i][1]);
    }
    for (const o of order) B.idx.push(base + o);
  }

  // Axis-aligned box in local space; mats = { px,nx,py,ny,pz,nz, all } bucket keys (null = skip face).
  box(min, max, mats, m = null) {
    const key = (f) => (f in mats ? mats[f] : mats.all);
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const faces = [
      ['px', [1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]],
      ['nx', [-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
      ['py', [0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]],
      ['ny', [0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      ['pz', [0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      ['nz', [0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]],
    ];
    for (const [f, n, pts] of faces) {
      const k = key(f);
      if (k) this.poly(k, pts, new THREE.Vector3(...n), m);
    }
  }

  // Triangular prism (gable): triangle in the xy plane (points [x,y]), extruded z0..z1.
  prism(tri, z0, z1, mats) {
    const key = (f) => (f in mats ? mats[f] : mats.all);
    const P = (p, z) => [p[0], p[1], z];
    if (key('pz')) this.poly(key('pz'), tri.map((p) => P(p, z1)), new THREE.Vector3(0, 0, 1));
    if (key('nz')) this.poly(key('nz'), tri.map((p) => P(p, z0)), new THREE.Vector3(0, 0, -1));
    const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    for (let i = 0; i < 3; i++) {
      const a = tri[i], b = tri[(i + 1) % 3];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const n = new THREE.Vector3(ey, -ex, 0).normalize();
      const mid = [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy];
      if (n.x * mid[0] + n.y * mid[1] < 0) n.negate();
      if (key('side')) this.poly(key('side'), [P(a, z0), P(b, z0), P(b, z1), P(a, z1)], n);
    }
  }

  // Soft, bevelled box (rounded edges) with planar UVs — for cozy furniture. r = edge radius.
  rbox(key, min, max, r = 0.015, m = null) {
    const w = max[0] - min[0], h = max[1] - min[1], d = max[2] - min[2];
    const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.max(rr, 1e-4));
    // planar UVs from the box's local (unrotated, translated) coordinates so grain stays aligned with the piece
    g.applyMatrix4(new THREE.Matrix4().makeTranslation((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2));
    this.geometry(key, g, m, { planar: true });
    g.dispose();
  }

  // Merge an arbitrary BufferGeometry (keeps its own UVs unless planar=true).
  geometry(key, geom, m = null, { planar = false } = {}) {
    const B = this._bucket(key);
    const g = geom.index ? geom : geom;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const base = B.pos.length / 3;
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i);
      _n.fromBufferAttribute(nor, i);
      let uvv = uv ? [uv.getX(i), uv.getY(i)] : [0, 0];
      if (planar) uvv = this._uv(key, _v, _n);
      if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_nm).normalize(); }
      B.pos.push(_v.x, _v.y, _v.z);
      B.nor.push(_n.x, _n.y, _n.z);
      B.uv.push(uvv[0], uvv[1]);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) B.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < pos.count; i++) B.idx.push(base + i);
  }

  build(materials, { castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [key, B] of this.buckets) {
      if (!B.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
      g.setIndex(B.idx);
      g.computeBoundingSphere();
      const mat = materials[key];
      if (!mat) { console.warn('kit: no material for', key); continue; }
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = key;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }
    return group;
  }
}
