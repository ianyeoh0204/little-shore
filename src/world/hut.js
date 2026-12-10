// The hut: a 6 × 5 m room on stilts. Raised plank floor, porch with railing and steps facing the sea,
// plank walls with a real door opening (swinging door), a big sea window over the window seat, a side
// window by the desk and a small back window over the kitchen; a thatched roof whose underside is a
// vaulted plank ceiling with exposed tie beams, a ridge beam and a king post.
// Everything in real metres; the same box list builds the walls and their colliders.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from './kit.js';
import { HUT, ZONES } from './layout.js';
import { getMaterials } from './materials.js';
import { thatchFringeTexture } from './textures.js';

export function createHut(collision) {
  const M = getMaterials();
  const kit = new Kit();
  const scales = { siding: 1.2, panel: 1.3, trim: 0.7, beam: 0.8, floor: 1.1, deck: 1.1, post: 0.9, ceiling: 1.2, rafter: 0.9, thatch: 1.4, door: 0.9 };
  for (const [k, s] of Object.entries(scales)) kit.uvScale.set(k, s);
  ['post', 'thatch', 'door', 'ceiling'].forEach((k) => kit.uvRotate.add(k));

  const W = HUT.w / 2, D = HUT.d / 2, T = HUT.wall;
  const F = HUT.floorY, G = HUT.ground, Yt = F + HUT.height;
  const P = HUT.porchDepth, PZ = D + T + P; // porch front edge (local z)
  const X = (x) => HUT.x + x, Z = (z) => HUT.z + z;
  const box = (x0, x1, y0, y1, z0, z1, mats) => kit.box([X(x0), y0, Z(z0)], [X(x1), y1, Z(z1)], mats);
  const solid = (x0, x1, y0, y1, z0, z1) => collision.addBox({ minX: X(x0), maxX: X(x1), minZ: Z(z0), maxZ: Z(z1), bottom: y0, top: y1 });
  const wall = (x0, x1, y0, y1, z0, z1, mats) => { box(x0, x1, y0, y1, z0, z1, mats); solid(x0, x1, y0, y1, z0, z1); };

  // --- Floor, porch, structure ---
  // slab and rim are inset 1 cm under the walls so their faces never share a plane with the siding
  const I = 0.01;
  box(-W - T + I, W + T - I, F - 0.1, F, -D - T + I, D + T, { py: 'floor', all: 'trim' });
  box(-W - T + I, W + T - I, F - 0.1, F, D + T, PZ, { py: 'deck', all: 'trim' });
  collision.addPlatform({ minX: X(-W - T), maxX: X(W + T), minZ: Z(-D - T), maxZ: Z(PZ), top: F, bottom: G - 1 });
  const rimY0 = F - 0.32, rimY1 = F - 0.1;
  box(-W - T + I, W + T - I, rimY0, rimY1, -D - T + I, -D - T + 0.1, { all: 'post' });
  box(-W - T + I, W + T - I, rimY0, rimY1, PZ - 0.1, PZ, { all: 'post' });
  box(-W - T + I, -W - T + 0.1, rimY0, rimY1, -D - T + I, PZ, { all: 'post' });
  box(W + T - 0.1, W + T - I, rimY0, rimY1, -D - T + I, PZ, { all: 'post' });
  box(-W - T, W + T, rimY0, rimY1, D + T - 0.05, D + T + 0.05, { all: 'post' });
  // stilts: a 3 × 4 grid under the room and porch
  for (const px of [-W - T + 0.08, 0, W + T - 0.08]) {
    for (const pz of [-D - T + 0.08, -D / 3, D / 3, D + T, PZ - 0.08]) {
      box(px - 0.08, px + 0.08, G - 0.5, rimY0, pz - 0.08, pz + 0.08, { all: 'post' });
    }
  }

  // Steps in front of the door (two treads + stringers).
  const sx0 = HUT.door.x0 - 0.12, sx1 = HUT.door.x1 + 0.12;
  const steps = [{ top: F - 0.2, z0: PZ, z1: PZ + 0.3 }, { top: F - 0.4, z0: PZ + 0.3, z1: PZ + 0.6 }];
  for (const s of steps) {
    box(sx0, sx1, s.top - 0.05, s.top, s.z0, s.z1 + 0.02, { all: 'deck' });
    box(sx0 + 0.02, sx1 - 0.02, G - 0.2, s.top - 0.05, s.z1 - 0.03, s.z1, { all: 'trim' });
    box(sx0, sx0 + 0.05, G - 0.2, s.top - 0.05, s.z0, s.z1, { all: 'post' });
    box(sx1 - 0.05, sx1, G - 0.2, s.top - 0.05, s.z0, s.z1, { all: 'post' });
    collision.addPlatform({ minX: X(sx0), maxX: X(sx1), minZ: Z(s.z0), maxZ: Z(s.z1), top: s.top, bottom: G - 1 });
  }

  // --- Walls (with openings) ---
  const y0 = F - 0.32;
  const wo = HUT.window, dr = HUT.door, sw = HUT.sideWindow, bw = HUT.backWindow, ww = HUT.westWindow;
  // A wall running along x between z0..z1, with rectangular openings [{a0, a1, y0, y1}] (y above the floor).
  function wallAlongX(z0, z1, openings, mats) {
    let a = -W - T;
    for (const o of [...openings].sort((p, q) => p.a0 - q.a0)) {
      wall(a, o.a0, y0, Yt, z0, z1, mats);
      if (o.y0 > 0) wall(o.a0, o.a1, y0, F + o.y0, z0, z1, mats);
      else box(o.a0, o.a1, y0, F, z0, z1, { py: 'floor', ...mats });
      wall(o.a0, o.a1, F + o.y1, Yt, z0, z1, mats);
      a = o.a1;
    }
    wall(a, W + T, y0, Yt, z0, z1, mats);
  }
  function wallAlongZ(x0, x1, openings, mats) {
    let a = -D;
    const zw = (za, zb, ya, yb) => wall(x0, x1, ya, yb, za, zb, mats);
    for (const o of openings) {
      zw(a, o.a0, y0, Yt);
      zw(o.a0, o.a1, y0, F + o.y0);
      zw(o.a0, o.a1, F + o.y1, Yt);
      a = o.a1;
    }
    zw(a, D, y0, Yt);
  }
  wallAlongX(D, D + T, [
    { a0: wo.x0, a1: wo.x1, y0: wo.sill, y1: wo.top },
    { a0: dr.x0, a1: dr.x1, y0: 0, y1: dr.top },
  ], { pz: 'siding', nz: 'panel', all: 'trim' });
  wallAlongX(-D - T, -D, [{ a0: bw.x0, a1: bw.x1, y0: bw.sill, y1: bw.top }], { nz: 'siding', pz: 'panel', all: 'trim' });
  wallAlongZ(-W - T, -W, [{ a0: ww.z0, a1: ww.z1, y0: ww.sill, y1: ww.top }], { nx: 'siding', px: 'panel', all: 'trim' });
  wallAlongZ(W, W + T, [{ a0: sw.z0, a1: sw.z1, y0: sw.sill, y1: sw.top }], { px: 'siding', nx: 'panel', all: 'trim' });
  // skirting board inside
  const sk = 0.09, st = 0.018;
  box(-W, W, F, F + sk, -D, -D + st, { all: 'beam' });
  box(-W, -W + st, F, F + sk, -D, ww.z0, { all: 'beam' });
  box(-W, -W + st, F, F + sk, ww.z1, D, { all: 'beam' });
  box(W - st, W, F, F + sk, -D, sw.z0, { all: 'beam' });
  box(W - st, W, F, F + sk, sw.z1, D, { all: 'beam' });
  box(-W, wo.x0, F, F + sk, D - st, D, { all: 'beam' });
  box(wo.x1, dr.x0, F, F + sk, D - st, D, { all: 'beam' });
  box(dr.x1, W, F, F + sk, D - st, D, { all: 'beam' });
  // corner boards
  for (const [cx, cz] of [[-W - T, D + T], [W + T, D + T], [-W - T, -D - T], [W + T, -D - T]]) {
    const sx = Math.sign(cx), sz = Math.sign(cz);
    box(Math.min(cx, cx + sx * 0.03), Math.max(cx, cx + sx * 0.03), y0, Yt, Math.min(cz - sz * 0.1, cz + sz * 0.03), Math.max(cz - sz * 0.1, cz + sz * 0.03), { all: 'trim' });
    box(Math.min(cx - sx * 0.1, cx), Math.max(cx - sx * 0.1, cx), y0, Yt, Math.min(cz, cz + sz * 0.03), Math.max(cz, cz + sz * 0.03), { all: 'trim' });
  }

  // Gables (whitewashed inside, siding outside)
  const tanP = Math.tan(HUT.pitch);
  const ridgeUnder = Yt + (W + T) * tanP;
  const tri = [[X(-W - T), Yt], [X(W + T), Yt], [X(0), ridgeUnder]];
  kit.prism(tri, Z(D), Z(D + T), { pz: 'siding', nz: 'panel', side: null });
  kit.prism(tri, Z(-D - T), Z(-D), { nz: 'siding', pz: 'panel', side: null });

  // Exposed structure: tie beams across the room at the wall top, a ridge beam, a king post, a wall plate.
  const beamH = 0.17, beamW = 0.13;
  for (const c of ZONES.beams) box(-W, W, Yt - beamH, Yt + 0.02, c - beamW / 2, c + beamW / 2, { all: 'beam' });
  box(-0.09, 0.09, ridgeUnder - 0.24, ridgeUnder, -D, D, { all: 'beam' });
  box(-0.06, 0.06, Yt + 0.02, ridgeUnder - 0.24, -0.06, 0.06, { all: 'beam' });
  for (const s of [-1, 1]) box(s > 0 ? W - 0.12 : -W, s > 0 ? W : -W + 0.12, Yt - 0.12, Yt, -D, D, { all: 'beam' });

  // Roof: two thick thatch slabs (plank ceiling on their underside), rafters underneath, a rounded ridge.
  const cosP = Math.cos(HUT.pitch), sinP = Math.sin(HUT.pitch);
  const over = 0.6;
  const sMax = (W + T + over) / cosP;
  const rz0 = Z(-D - T - 0.5), rz1 = Z(PZ + 0.4);
  for (const side of [1, -1]) {
    const m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(side * cosP, -sinP, 0),
      new THREE.Vector3(side * sinP, cosP, 0),
      new THREE.Vector3(0, 0, 1),
    ).setPosition(X(0), ridgeUnder, 0);
    kit.box([-0.14, 0, rz0], [sMax, 0.26, rz1], { py: 'thatch', ny: 'ceiling', px: 'thatch', pz: 'thatch', nz: 'thatch', nx: null }, m);
    // thicker eave lip
    kit.box([sMax - 0.6, 0.22, rz0 - 0.05], [sMax + 0.06, 0.38, rz1 + 0.05], { py: 'thatch', ny: 'thatch', px: 'thatch', pz: 'thatch', nz: 'thatch', nx: 'thatch' }, m);
    // rafters
    for (let z = rz0 + 0.3; z < rz1 - 0.1; z += 0.62) {
      kit.box([0.1, -0.11, z - 0.04], [sMax - 0.05, 0, z + 0.04], { all: 'rafter' }, m);
    }
  }
  const ridgeLen = rz1 - rz0 + 0.1;
  const ridgeGeo = new THREE.CylinderGeometry(0.22, 0.22, ridgeLen, 14, 1);
  kit.geometry('thatch', ridgeGeo, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(X(0), ridgeUnder + 0.24, (rz0 + rz1) / 2), { planar: true });

  // Porch posts and front beam (carry the roof)
  for (const px of [-W - T + 0.08, W + T - 0.08]) {
    box(px - 0.07, px + 0.07, F, Yt + 0.02, PZ - 0.15, PZ - 0.01, { all: 'post' });
    collision.addBox({ minX: X(px - 0.08), maxX: X(px + 0.08), minZ: Z(PZ - 0.16), maxZ: Z(PZ), bottom: F, top: Yt });
  }
  box(-W - T - 0.1, W + T + 0.1, Yt - 0.16, Yt + 0.02, PZ - 0.16, PZ, { all: 'post' });
  for (const px of [-W - T + 0.08, W + T - 0.08]) box(px - 0.05, px + 0.05, Yt - 0.14, Yt, D + T, PZ - 0.15, { all: 'post' });

  // Railings (sides and front, gap for the steps)
  const railRun = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const r = (a0, a1, yy0, yy1, t0, t1) => alongX ? box(a0, a1, yy0, yy1, t0, t1, { all: 'trim' }) : box(t0, t1, yy0, yy1, a0, a1, { all: 'trim' });
    const c = alongX ? az : ax;
    const a0 = alongX ? Math.min(ax, bx) : Math.min(az, bz), a1 = a0 + len;
    r(a0, a1, F + 0.84, F + 0.9, c - 0.045, c + 0.045);
    r(a0, a1, F + 0.1, F + 0.15, c - 0.03, c + 0.03);
    const n = Math.max(2, Math.round(len / 0.12));
    for (let i = 1; i < n; i++) {
      const a = a0 + (len * i) / n;
      r(a - 0.018, a + 0.018, F + 0.15, F + 0.84, c - 0.018, c + 0.018);
    }
    for (const a of [a0, a1]) r(a - 0.04, a + 0.04, F, F + 0.95, c - 0.04, c + 0.04);
    if (alongX) collision.addBox({ minX: X(a0), maxX: X(a1), minZ: Z(c - 0.05), maxZ: Z(c + 0.05), bottom: F, top: F + 0.9 });
    else collision.addBox({ minX: X(c - 0.05), maxX: X(c + 0.05), minZ: Z(a0), maxZ: Z(a1), bottom: F, top: F + 0.9 });
  };
  railRun(-W - T + 0.05, D + T + 0.05, -W - T + 0.05, PZ - 0.17);
  railRun(W + T - 0.05, D + T + 0.05, W + T - 0.05, PZ - 0.17);
  railRun(-W - T + 0.05, PZ - 0.06, sx0 - 0.02, PZ - 0.06);
  railRun(sx1 + 0.02, PZ - 0.06, W + T - 0.05, PZ - 0.06);

  // Window and door casings (weathered outside, honey wood inside), sills
  const casingX = (x0, x1, yb, yt, zOut, zIn, sOut) => {
    for (const [za, zb, mat] of [[zOut, zOut + sOut * 0.025, 'trim'], [zIn - sOut * 0.025, zIn, 'beam']]) {
      const z0 = Math.min(za, zb), z1 = Math.max(za, zb);
      box(x0 - 0.09, x0, yb, yt + 0.09, z0, z1, { all: mat });
      box(x1, x1 + 0.09, yb, yt + 0.09, z0, z1, { all: mat });
      box(x0 - 0.09, x1 + 0.09, yt, yt + 0.09, z0, z1, { all: mat });
    }
  };
  casingX(wo.x0, wo.x1, F + wo.sill, F + wo.top, D + T, D, 1);
  box(wo.x0 - 0.13, wo.x1 + 0.13, F + wo.sill - 0.05, F + wo.sill, D - 0.1, D + T + 0.1, { all: 'beam', pz: 'trim', ny: 'trim' });
  // two slim mullions divide the big window into three lights
  for (const k of [1, 2]) {
    const mx = wo.x0 + ((wo.x1 - wo.x0) * k) / 3;
    box(mx - 0.025, mx + 0.025, F + wo.sill, F + wo.top, D + 0.02, D + T - 0.02, { all: 'beam' });
  }
  casingX(dr.x0, dr.x1, F, F + dr.top, D + T, D, 1);
  casingX(bw.x0, bw.x1, F + bw.sill, F + bw.top, -D - T, -D, -1);
  box(bw.x0 - 0.1, bw.x1 + 0.1, F + bw.sill - 0.04, F + bw.sill, -D - T - 0.08, -D + 0.06, { all: 'beam', nz: 'trim', ny: 'trim' });
  // east window casing (in the x direction)
  for (const [xa, xb, mat] of [[W + T, W + T + 0.025, 'trim'], [W - 0.025, W, 'beam']]) {
    box(xa, xb, F + sw.sill, F + sw.top + 0.09, sw.z0 - 0.09, sw.z0, { all: mat });
    box(xa, xb, F + sw.sill, F + sw.top + 0.09, sw.z1, sw.z1 + 0.09, { all: mat });
    box(xa, xb, F + sw.top, F + sw.top + 0.09, sw.z0 - 0.09, sw.z1 + 0.09, { all: mat });
  }
  box(W - 0.08, W + T + 0.1, F + sw.sill - 0.05, F + sw.sill, sw.z0 - 0.12, sw.z1 + 0.12, { all: 'beam', px: 'trim', ny: 'trim' });
  // west window casing
  for (const [xa, xb, mat] of [[-W - T - 0.025, -W - T, 'trim'], [-W, -W + 0.025, 'beam']]) {
    box(xa, xb, F + ww.sill, F + ww.top + 0.09, ww.z0 - 0.09, ww.z0, { all: mat });
    box(xa, xb, F + ww.sill, F + ww.top + 0.09, ww.z1, ww.z1 + 0.09, { all: mat });
    box(xa, xb, F + ww.top, F + ww.top + 0.09, ww.z0 - 0.09, ww.z1 + 0.09, { all: mat });
  }
  box(-W - T - 0.1, -W + 0.1, F + ww.sill - 0.05, F + ww.sill, ww.z0 - 0.12, ww.z1 + 0.12, { all: 'beam', nx: 'trim', ny: 'trim' });

  // Shutters (open, slightly off the wall) on the side and back windows
  const shutter = (hx, hz, ang, w, yb, h) => {
    const g = new THREE.BoxGeometry(Math.abs(w), h, 0.03).translate(w / 2, h / 2, 0);
    const m = new THREE.Matrix4().makeRotationY(ang).setPosition(X(hx), yb, Z(hz));
    kit.geometry('shutter', g, m);
  };
  const sww = (sw.z1 - sw.z0) / 2, swh = sw.top - sw.sill;
  shutter(W + T + 0.05, sw.z0 - 0.1, Math.atan2(0.98, 0.2), sww, F + sw.sill, swh);
  shutter(W + T + 0.05, sw.z1 + 0.1, Math.atan2(-0.98, 0.2), sww, F + sw.sill, swh);
  const wwh = (ww.z1 - ww.z0) / 2, wwt = ww.top - ww.sill;
  shutter(-W - T - 0.05, ww.z0 - 0.1, Math.atan2(-0.98, 0.2), -wwh, F + ww.sill, wwt);
  shutter(-W - T - 0.05, ww.z1 + 0.1, Math.atan2(0.98, 0.2), -wwh, F + ww.sill, wwt);
  const bww = (bw.x1 - bw.x0) / 2, bwh = bw.top - bw.sill;
  shutter(bw.x0 - 0.1, -D - T - 0.05, -0.22, -bww, F + bw.sill, bwh);
  shutter(bw.x1 + 0.1, -D - T - 0.05, 0.22, bww, F + bw.sill, bwh);

  const group = kit.build(M);
  group.name = 'hut';

  // --- Soft stylised thatch: overlapping rows of straw fringe over the roof, a hanging fringe at the eaves
  // and along the gable edges, and a plump ridge bundle. (The plank roof slabs stay underneath as the ceiling.)
  {
    const fringeTex = thatchFringeTexture();
    const fringeMat = new THREE.MeshStandardMaterial({ map: fringeTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
    fringeMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.35));');
    };
    fringeMat.customProgramCacheKey = () => 'ls-thatch-fringe';
    const geos = [];
    const zLen = rz1 - rz0 + 0.24, zMid = (rz0 + rz1) / 2;
    // a strip in roof-local space: x down the slope from s0 to s1, lifted `lift` above the slab, hanging `hang`
    // below its own plane at the bottom (beyond `sEdge` it bends down like a real fringe)
    function strip(m, s0, s1, lift, droop, uRepeat) {
      const NX = 6, NZ = 40;
      const g = new THREE.PlaneGeometry(1, 1, NZ, NX);
      const P = g.attributes.position, UV = g.attributes.uv;
      for (let i = 0; i < P.count; i++) {
        const u = P.getX(i) + 0.5, v = P.getY(i) + 0.5; // u along the ridge, v: 1 top … 0 bottom
        const sx = s0 + (1 - v) * (s1 - s0);
        const beyond = Math.max(0, sx - sMax + 0.05);
        const wav = 0.012 * Math.sin(u * zLen * 9 + s0 * 7);
        const y = 0.26 + lift + wav - droop * (1 - v) * (1 - v) - beyond * 0.9;
        P.setXYZ(i, sx, y, zMid - zLen / 2 + u * zLen);
        UV.setXY(i, u * uRepeat, v);
      }
      g.applyMatrix4(m);
      g.computeVertexNormals();
      geos.push(g);
    }
    for (const side of [1, -1]) {
      const m = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(side * cosP, -sinP, 0),
        new THREE.Vector3(side * sinP, cosP, 0),
        new THREE.Vector3(0, 0, 1),
      ).setPosition(X(0), ridgeUnder, 0);
      const rows = 6;
      for (let r = 0; r < rows; r++) {
        const s0 = (r / rows) * (sMax - 0.2) - 0.1;
        strip(m, s0, s0 + 0.8, 0.05 + r * 0.02, 0.08, 7);
      }
      // the eave: a thick fringe that hangs over the edge
      strip(m, sMax - 0.7, sMax + 0.2, 0.1, 0.05, 8);
      strip(m, sMax - 0.45, sMax + 0.55, 0.16, 0.1, 9);
    }
    // gable edges: fringe hanging along both sloping edges at the front and back
    for (const zEdge of [rz0 - 0.06, rz1 + 0.06]) {
      for (const side of [1, -1]) {
        const L = sMax + 0.2;
        const g = new THREE.PlaneGeometry(1, 1, 24, 3);
        const P = g.attributes.position, UV = g.attributes.uv;
        for (let i = 0; i < P.count; i++) {
          const u = P.getX(i) + 0.5, v = P.getY(i) + 0.5;
          const sx = u * L;
          const x = X(0) + side * sx * cosP, yTop = ridgeUnder + 0.36 - sx * sinP;
          P.setXYZ(i, x, yTop - (1 - v) * 0.6, zEdge + (zEdge > 0 ? 1 : -1) * (1 - v) * 0.08);
          UV.setXY(i, u * 4, v);
        }
        g.computeVertexNormals();
        geos.push(g);
      }
    }
    const fringe = new THREE.Mesh(mergeGeometries(geos), fringeMat);
    fringe.castShadow = true; fringe.receiveShadow = true;
    fringe.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: fringeTex, alphaTest: 0.45 });
    group.add(fringe);
  }

  // --- Door (its own pivot) ---
  const dk = new Kit();
  dk.uvScale.set('door', 0.9);
  dk.uvRotate.add('door');
  const dw = dr.x1 - dr.x0 - 0.02, dh = dr.top - 0.02;
  dk.box([-dw, 0.01, -0.022], [0, dh, 0.022], { all: 'door' });
  for (const yy of [0.32, dh - 0.32]) dk.box([-dw + 0.06, yy - 0.06, -0.05], [-0.06, yy + 0.06, -0.022], { all: 'trim' });
  const brace = new THREE.Matrix4().makeRotationZ(Math.atan2(dh - 0.64, dw - 0.12)).setPosition(-dw / 2, dh / 2, -0.036);
  dk.box([-(Math.hypot(dh - 0.64, dw - 0.12)) / 2, -0.05, -0.014], [(Math.hypot(dh - 0.64, dw - 0.12)) / 2, 0.05, 0.014], { all: 'trim' }, brace);
  for (const zz of [0.045, -0.06]) dk.geometry('metal', new THREE.SphereGeometry(0.028, 12, 8), new THREE.Matrix4().makeTranslation(-dw + 0.09, 1.0, zz));
  const doorMesh = dk.build(M);
  const pivot = new THREE.Group();
  pivot.position.set(X(dr.x1 - 0.01), F, Z(D + 0.04));
  pivot.add(doorMesh);
  group.add(pivot);

  const doorCenter = new THREE.Vector2(X((dr.x0 + dr.x1) / 2), Z(D + T / 2));
  const door = {
    openness: 0, target: 0, lastNear: -99,
    collider: collision.addBox({ minX: X(dr.x0), maxX: X(dr.x1), minZ: Z(D), maxZ: Z(D + T), bottom: F, top: F + dr.top, active: () => door.openness < 0.7 }),
    update(dt, t, px, pz) {
      const d = Math.hypot(px - doorCenter.x, pz - doorCenter.y);
      if (d < 1.5) this.lastNear = t;
      this.target = t - this.lastNear < 1.2 ? 1 : 0;
      const speed = this.target ? 2.4 : 0.9;
      this.openness += Math.sign(this.target - this.openness) * Math.min(Math.abs(this.target - this.openness), dt * speed);
      const e = this.openness * this.openness * (3 - 2 * this.openness);
      pivot.rotation.y = -e * (100 * Math.PI) / 180;
    },
  };

  return {
    group,
    door,
    floorY: F,
    ceilingY: Yt,
    ridgeY: ridgeUnder,
    interior: { minX: X(-W), maxX: X(W), minZ: Z(-D), maxZ: Z(D) },
    windowCenter: new THREE.Vector3(X((wo.x0 + wo.x1) / 2), F + (wo.sill + wo.top) / 2, Z(D + T / 2)),
    porchLampPos: new THREE.Vector3(X(dr.x0 - 0.35), Yt - 0.3, Z(D + T + 0.3)),
  };
}
