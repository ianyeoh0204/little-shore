// The hut: raised plank floor on posts, porch with railing and steps, plank walls with a real door
// opening (swinging door) and a sea-facing window with open shutters, thatched pitched roof over the porch.
// Everything in real metres; the same box list builds the walls and their colliders.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { HUT } from './layout.js';
import { getMaterials } from './materials.js';

export function createHut(collision) {
  const M = getMaterials();
  const kit = new Kit();
  const scales = { siding: 1.2, panel: 1.2, trim: 0.7, floor: 1.0, deck: 1.1, post: 0.9, ceiling: 1.0, rafter: 0.9, thatch: 1.4, door: 0.9 };
  for (const [k, s] of Object.entries(scales)) kit.uvScale.set(k, s);
  ['panel', 'post', 'thatch', 'door'].forEach((k) => kit.uvRotate.add(k));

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
  for (const px of [-W - T + 0.07, W + T - 0.07]) {
    for (const pz of [-D - T + 0.07, 0, D + T, PZ - 0.07]) {
      box(px - 0.07, px + 0.07, G - 0.5, rimY0, pz - 0.07, pz + 0.07, { all: 'post' });
    }
  }
  box(-0.07, 0.07, G - 0.5, rimY0, -0.07, 0.07, { all: 'post' });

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

  // --- Walls ---
  const y0 = F - 0.32;
  const wo = HUT.window, dr = HUT.door, sw = HUT.sideWindow;
  const front = { pz: 'siding', nz: 'panel', all: 'trim' };
  wall(-W - T, wo.x0, y0, Yt, D, D + T, front);
  wall(wo.x0, wo.x1, y0, F + wo.sill, D, D + T, front);
  wall(wo.x0, wo.x1, F + wo.top, Yt, D, D + T, front);
  wall(wo.x1, dr.x0, y0, Yt, D, D + T, front);
  box(dr.x0, dr.x1, y0, F, D, D + T, { py: 'floor', pz: 'siding', nz: 'panel', all: 'trim' });
  wall(dr.x0, dr.x1, F + dr.top, Yt, D, D + T, front);
  wall(dr.x1, W + T, y0, Yt, D, D + T, front);
  wall(-W - T, W + T, y0, Yt, -D - T, -D, { nz: 'siding', pz: 'panel', all: 'trim' });
  wall(-W - T, -W, y0, Yt, -D, D, { nx: 'siding', px: 'panel', all: 'trim' });
  const east = { px: 'siding', nx: 'panel', all: 'trim' };
  wall(W, W + T, y0, Yt, -D, sw.z0, east);
  wall(W, W + T, y0, F + sw.sill, sw.z0, sw.z1, east);
  wall(W, W + T, F + sw.top, Yt, sw.z0, sw.z1, east);
  wall(W, W + T, y0, Yt, sw.z1, D, east);
  // corner boards
  for (const [cx, cz] of [[-W - T, D + T], [W + T, D + T], [-W - T, -D - T], [W + T, -D - T]]) {
    const sx = Math.sign(cx), sz = Math.sign(cz);
    box(Math.min(cx, cx + sx * 0.03), Math.max(cx, cx + sx * 0.03), y0, Yt, Math.min(cz - sz * 0.1, cz + sz * 0.03), Math.max(cz - sz * 0.1, cz + sz * 0.03), { all: 'trim' });
    box(Math.min(cx - sx * 0.1, cx), Math.max(cx - sx * 0.1, cx), y0, Yt, Math.min(cz, cz + sz * 0.03), Math.max(cz, cz + sz * 0.03), { all: 'trim' });
  }

  // Gables
  const tanP = Math.tan(HUT.pitch);
  const ridgeUnder = Yt + (W + T) * tanP;
  const tri = [[X(-W - T), Yt], [X(W + T), Yt], [X(0), ridgeUnder]];
  kit.prism(tri, Z(D), Z(D + T), { pz: 'siding', nz: 'trim', side: null });
  kit.prism(tri, Z(-D - T), Z(-D), { nz: 'siding', pz: 'trim', side: null });

  // Ceiling + beams
  box(-W, W, Yt - 0.04, Yt, -D, D, { ny: 'ceiling', all: null });
  for (const c of [-0.75, 0.75]) box(-W, W, Yt - 0.17, Yt - 0.04, c - 0.06, c + 0.06, { all: 'trim' });

  // Roof: two thick thatch slabs, rafter boards underneath, a rounded ridge.
  const cosP = Math.cos(HUT.pitch), sinP = Math.sin(HUT.pitch);
  const over = 0.55;
  const sMax = (W + T + over) / cosP;
  const rz0 = Z(-D - T - 0.45), rz1 = Z(PZ + 0.35);
  for (const side of [1, -1]) {
    const m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(side * cosP, -sinP, 0),
      new THREE.Vector3(side * sinP, cosP, 0),
      new THREE.Vector3(0, 0, 1),
    ).setPosition(X(0), ridgeUnder, 0);
    kit.box([-0.14, 0, rz0], [sMax, 0.24, rz1], { py: 'thatch', ny: 'rafter', px: 'thatch', pz: 'thatch', nz: 'thatch', nx: null }, m);
    // thicker eave lip
    kit.box([sMax - 0.55, 0.2, rz0 - 0.04], [sMax + 0.05, 0.34, rz1 + 0.04], { py: 'thatch', ny: 'thatch', px: 'thatch', pz: 'thatch', nz: 'thatch', nx: 'thatch' }, m);
    // rafters visible from the porch
    for (let z = rz0 + 0.3; z < rz1 - 0.1; z += 0.6) {
      kit.box([0.1, -0.1, z - 0.035], [sMax - 0.05, 0, z + 0.035], { all: 'rafter' }, m);
    }
  }
  const ridgeLen = rz1 - rz0 + 0.1;
  const ridgeGeo = new THREE.CylinderGeometry(0.2, 0.2, ridgeLen, 14, 1);
  kit.geometry('thatch', ridgeGeo, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(X(0), ridgeUnder + 0.22, (rz0 + rz1) / 2), { planar: true });

  // Porch posts and front beam (carry the roof)
  for (const px of [-W - T + 0.07, W + T - 0.07]) {
    box(px - 0.065, px + 0.065, F, Yt + 0.02, PZ - 0.14, PZ - 0.01, { all: 'post' });
    collision.addBox({ minX: X(px - 0.07), maxX: X(px + 0.07), minZ: Z(PZ - 0.15), maxZ: Z(PZ), bottom: F, top: Yt });
  }
  box(-W - T - 0.1, W + T + 0.1, Yt - 0.16, Yt + 0.02, PZ - 0.15, PZ, { all: 'post' });
  for (const px of [-W - T + 0.07, W + T - 0.07]) box(px - 0.05, px + 0.05, Yt - 0.14, Yt, D + T, PZ - 0.14, { all: 'post' });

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
  railRun(-W - T + 0.05, D + T + 0.05, -W - T + 0.05, PZ - 0.16);
  railRun(W + T - 0.05, D + T + 0.05, W + T - 0.05, PZ - 0.16);
  railRun(-W - T + 0.05, PZ - 0.06, sx0 - 0.02, PZ - 0.06);
  railRun(sx1 + 0.02, PZ - 0.06, W + T - 0.05, PZ - 0.06);

  // Window and door casings, sills
  const casing = (x0, x1, yb, yt, zOut, zIn) => {
    for (const [za, zb] of [[zOut, zOut + 0.025], [zIn - 0.025, zIn]]) {
      box(x0 - 0.09, x0, yb, yt + 0.09, za, zb, { all: 'trim' });
      box(x1, x1 + 0.09, yb, yt + 0.09, za, zb, { all: 'trim' });
      box(x0 - 0.09, x1 + 0.09, yt, yt + 0.09, za, zb, { all: 'trim' });
    }
  };
  casing(wo.x0, wo.x1, F + wo.sill, F + wo.top, D + T, D);
  box(wo.x0 - 0.13, wo.x1 + 0.13, F + wo.sill - 0.05, F + wo.sill, D - 0.06, D + T + 0.1, { all: 'trim' });
  casing(dr.x0, dr.x1, F, F + dr.top, D + T, D);
  // east window casing (in the x direction)
  for (const [xa, xb] of [[W + T, W + T + 0.025], [W - 0.025, W]]) {
    box(xa, xb, F + sw.sill, F + sw.top + 0.09, sw.z0 - 0.09, sw.z0, { all: 'trim' });
    box(xa, xb, F + sw.sill, F + sw.top + 0.09, sw.z1, sw.z1 + 0.09, { all: 'trim' });
    box(xa, xb, F + sw.top, F + sw.top + 0.09, sw.z0 - 0.09, sw.z1 + 0.09, { all: 'trim' });
  }
  box(W - 0.06, W + T + 0.1, F + sw.sill - 0.05, F + sw.sill, sw.z0 - 0.12, sw.z1 + 0.12, { all: 'trim' });

  // Shutters (open, slightly off the wall)
  const shutter = (hx, hz, ang, w, yb, h) => {
    const g = new THREE.BoxGeometry(w, h, 0.03).translate(w / 2, h / 2, 0);
    const m = new THREE.Matrix4().makeRotationY(ang).setPosition(X(hx), yb, Z(hz));
    kit.geometry('shutter', g, m);
  };
  const ww = (wo.x1 - wo.x0) / 2, wh = wo.top - wo.sill;
  shutter(wo.x0 - 0.1, D + T + 0.05, Math.PI + 0.22, ww, F + wo.sill, wh);
  shutter(wo.x1 + 0.1, D + T + 0.05, -0.22, ww, F + wo.sill, wh);
  const sww = (sw.z1 - sw.z0) / 2, swh = sw.top - sw.sill;
  shutter(W + T + 0.05, sw.z0 - 0.1, Math.atan2(0.98, 0.2), sww, F + sw.sill, swh);
  shutter(W + T + 0.05, sw.z1 + 0.1, Math.atan2(-0.98, 0.2), sww, F + sw.sill, swh);

  const group = kit.build(M);
  group.name = 'hut';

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
    interior: { minX: X(-W), maxX: X(W), minZ: Z(-D), maxZ: Z(D) },
    windowCenter: new THREE.Vector3(X((wo.x0 + wo.x1) / 2), F + (wo.sill + wo.top) / 2, Z(D + T / 2)),
    porchLampPos: new THREE.Vector3(X((dr.x0 + dr.x1) / 2 - 0.75), Yt - 0.25, Z(D + T + 0.35)),
  };
}
