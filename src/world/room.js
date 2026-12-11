// The room inside the hut (6 × 5 m), blocked out in cozy zones (positions in layout.js ZONES):
//  - sleeping nook: bed with patchwork quilt and pillows, bedside table, lamp, books, a picture
//  - window seat under the big sea window: built-in bench, cushions, folded blanket, flowers on the sill
//  - desk zone: desk, chair, desk lamp, mug, and the big photo wall (your photos as polaroids)
//  - kitchen corner: painted counter, open shelves with cups and jars, kettle, fruit basket
//  - braided rug, bookshelf, floor and hanging plants, string lights along a beam, curtains in the breeze.
// Built in hut-local coordinates (origin = centre of the floor, +z toward the sea window wall).
// Light: daylight through the openings (one-sided area lights), a warm bounce from the sun patch on the
// floor, and lamps + string lights in the evening. Stage 3 adds the full detail.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Kit } from './kit.js';
import { createDecor } from './decor.js';
import { createAlbumShelf } from './albums.js';
import { createRoomExtras } from './roomextras.js';
import { createGlow } from './glow.js';
import { HUT, ZONES } from './layout.js';
import { getMaterials, interior, patchFoliage, INDOOR_PLANT_LIFT } from './materials.js';
import { quiltTexture, corkTexture, paperTexture, fabricTexture, leafClusterTexture, woodTexture, stripeTexture, pictureTexture } from './textures.js';
import { mulberry32, smoothstep } from './noise.js';
import { QUALITY } from './quality.js';

const D = HUT.d / 2, W = HUT.w / 2;
const C = {
  coral: [236, 112, 88], turquoise: [64, 178, 172], honey: [240, 176, 80], cream: [248, 238, 214],
  butter: [246, 214, 122], sage: [140, 192, 150], pink: [244, 164, 150], sky: [108, 190, 222],
};

export function createRoom(collision, shared) {
  RectAreaLightUniformsLib.init();
  const M = getMaterials();
  const F = HUT.floorY;
  const root = new THREE.Group();
  root.name = 'room';
  root.position.set(HUT.x, F, HUT.z);
  const toWorld = (x, z) => [HUT.x + x, HUT.z + z];
  const solid = (x0, x1, z0, z1, top, bottom = 0) => {
    const [a, b] = toWorld(x0, z0), [c, d] = toWorld(x1, z1);
    collision.addBox({ minX: Math.min(a, c), maxX: Math.max(a, c), minZ: Math.min(b, d), maxZ: Math.max(b, d), bottom: F + bottom, top: F + top });
  };
  const circle = (x, z, r, top, bottom = 0) => {
    const [wx, wz] = toWorld(x, z);
    collision.addCircle({ x: wx, z: wz, r, bottom: F + bottom, top: F + top });
  };
  const mat = (opts) => interior(new THREE.MeshStandardMaterial(opts));
  const fabric = (key, tone, weave = 0.08) => mat({ map: fabricTexture(key, tone, weave), roughness: 0.95 });
  const add = (o, parent = root) => { o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  const mesh = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return add(o, parent); };

  // Merge a group's direct child meshes that share a material into one mesh each (leaf cards → 1 draw).
  function mergeChildren(group) {
    const byMat = new Map();
    for (const c of [...group.children]) {
      if (!c.isMesh || c.children.length) continue;
      c.updateMatrix();
      const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.applyMatrix4(c.matrix);
      if (!byMat.has(c.material)) byMat.set(c.material, []);
      byMat.get(c.material).push(g);
      group.remove(c);
    }
    for (const [m, geos] of byMat) {
      const merged = new THREE.Mesh(mergeGeometries(geos), m);
      merged.castShadow = true; merged.receiveShadow = true;
      group.add(merged);
    }
    return group;
  }

  const kit = new Kit();
  // Cozy, soft furniture: every single-material box gets rounded edges (radius scaled to its size).
  {
    const hard = kit.box.bind(kit);
    kit.box = (min, max, mats, m) => {
      const keys = Object.keys(mats);
      if (keys.length === 1 && keys[0] === 'all' && !m) {
        const t = Math.min(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
        kit.rbox(mats.all, min, max, Math.min(0.018, t * 0.35));
      } else hard(min, max, mats, m);
    };
  }
  kit.uvScale.set('furniture', 0.8);
  kit.uvScale.set('furnitureLight', 0.8);
  kit.uvScale.set('paint', 0.7);
  const paint = mat({ map: woodTexture({ key: 'paintTeal', boards: 4, tone: [86, 184, 178], weather: 0.0, seed: 21, gap: 0.006, soft: 0.4 }), roughness: 0.6 });
  const kitMats = { ...M, paint };

  // shared bits
  const ceramic = (hex, r = 0.35) => mat({ color: hex, roughness: r });
  const wicker = mat({ map: woodTexture({ key: 'wicker', boards: 10, tone: [214, 172, 112], weather: 0, seed: 33, gap: 0.03 }), roughness: 0.9 });

  // ================= Sleeping nook =================
  const B = ZONES.bed;
  const bcx = (B.x0 + B.x1) / 2;
  for (const [lx, lz] of [[B.x0 + 0.05, B.z0 + 0.05], [B.x1 - 0.05, B.z0 + 0.05], [B.x0 + 0.05, B.z1 - 0.05], [B.x1 - 0.05, B.z1 - 0.05]]) {
    kit.box([lx - 0.045, 0, lz - 0.045], [lx + 0.045, 0.32, lz + 0.045], { all: 'furniture' });
  }
  kit.box([B.x0, 0.2, B.z0], [B.x1, 0.34, B.z0 + 0.05], { all: 'furniture' });
  kit.box([B.x0, 0.2, B.z1 - 0.05], [B.x1, 0.34, B.z1], { all: 'furniture' });
  kit.box([B.x0, 0.2, B.z0], [B.x0 + 0.05, 0.34, B.z1], { all: 'furniture' });
  kit.box([B.x1 - 0.05, 0.2, B.z0], [B.x1, 0.34, B.z1], { all: 'furniture' });
  // headboard (against the north wall) with slats, low footboard
  kit.box([B.x0, 0.32, B.z0], [B.x1, 0.38, B.z0 + 0.06], { all: 'furniture' });
  kit.box([B.x0, 1.0, B.z0], [B.x1, 1.08, B.z0 + 0.06], { all: 'furniture' });
  for (let i = 0; i < 7; i++) {
    const x = B.x0 + 0.12 + (i * (B.x1 - B.x0 - 0.24)) / 6;
    kit.box([x - 0.035, 0.38, B.z0 + 0.015], [x + 0.035, 1.0, B.z0 + 0.05], { all: 'furniture' });
  }
  for (const x of [B.x0 + 0.045, B.x1 - 0.045]) kit.box([x - 0.045, 0, B.z0], [x + 0.045, 1.12, B.z0 + 0.07], { all: 'furniture' });
  kit.box([B.x0, 0.32, B.z1 - 0.06], [B.x1, 0.56, B.z1], { all: 'furniture' });
  solid(B.x0, B.x1, B.z0, B.z1, 0.55);

  const mattressTop = 0.54;
  mesh(new RoundedBoxGeometry(B.x1 - B.x0 - 0.08, 0.2, B.z1 - B.z0 - 0.12, 3, 0.05), M.linen, bcx, mattressTop - 0.1, (B.z0 + B.z1) / 2);

  // Quilt: a draped grid over the lower part of the bed.
  const quiltMat = mat({ map: quiltTexture(), roughness: 0.95, side: THREE.DoubleSide });
  {
    const qw = 1.9, ql = 1.75, nx = 48, nz = 52;
    const g = new THREE.PlaneGeometry(qw, ql, nx, nz);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const hw = (B.x1 - B.x0 - 0.08) / 2 - 0.02, footZ = B.z1 - 0.07, r = 0.07;
    const zTop = footZ - (ql - 0.32);
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getZ(i);
      let z = zTop + (v + ql / 2);
      let x = u, y = mattressTop + 0.014;
      const s = Math.abs(u) - hw;
      if (s > 0) {
        const sign = Math.sign(u);
        if (s < (r * Math.PI) / 2) { const a = s / r; x = sign * (hw + r * Math.sin(a)); y -= r * (1 - Math.cos(a)); }
        else { x = sign * (hw + r); y -= r + (s - (r * Math.PI) / 2); }
      }
      const t = z - footZ;
      if (t > 0) {
        if (t < (r * Math.PI) / 2) { const a = t / r; z = footZ + r * Math.sin(a); y -= r * (1 - Math.cos(a)); }
        else { z = footZ + r; y -= r + (t - (r * Math.PI) / 2); }
      }
      y = Math.max(y, 0.26);
      y += 0.01 * Math.sin(u * 19 + v * 7) * Math.sin(v * 11) * (s < 0 && t < 0 ? 1 : 0.3);
      if (v < -ql / 2 + 0.22) y += 0.025 * (1 - (v + ql / 2) / 0.22);
      pos.setXYZ(i, x + bcx, y, z);
    }
    g.computeVertexNormals();
    add(new THREE.Mesh(g, quiltMat));
  }
  // pillows
  const pillowGeo = (() => {
    const pg = new RoundedBoxGeometry(0.6, 0.14, 0.38, 4, 0.065);
    const p = pg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const puff = 1 - Math.pow(Math.abs(x) / 0.3, 4) * 0.5 - Math.pow(Math.abs(z) / 0.19, 4) * 0.35;
      p.setY(i, y * Math.max(0.35, puff));
    }
    pg.computeVertexNormals();
    return pg;
  })();
  {
    const p1 = mesh(pillowGeo, M.linen, bcx - 0.32, mattressTop + 0.17, B.z0 + 0.22);
    p1.rotation.set(-1.15, 0.05, 0);
    const p2 = mesh(pillowGeo, M.linen, bcx + 0.32, mattressTop + 0.17, B.z0 + 0.22);
    p2.rotation.set(-1.1, -0.06, 0);
    const p3 = mesh(pillowGeo, mat({ map: stripeTexture('cushionCoral', [C.coral, C.cream], 10), roughness: 0.95 }), bcx - 0.15, mattressTop + 0.12, B.z0 + 0.42);
    p3.scale.set(0.72, 1.1, 0.95); p3.rotation.set(-0.9, 0.25, 0.05);
    const p4 = mesh(pillowGeo, fabric('cushionTurq', C.turquoise, 0.1), bcx + 0.22, mattressTop + 0.1, B.z0 + 0.46);
    p4.scale.set(0.6, 1.1, 0.85); p4.rotation.set(-0.8, -0.3, -0.05);
  }
  // picture above the bed (west wall)
  {
    const pw = 0.62, ph = 0.46;
    kit.box([-W, 1.38, -1.7], [-W + 0.035, 1.38 + ph + 0.08, -1.7 + pw + 0.08], { all: 'furnitureLight' });
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat({ map: pictureTexture('pictureBed', 3), roughness: 0.6 }));
    pic.position.set(-W + 0.037, 1.38 + 0.04 + ph / 2, -1.7 + 0.04 + pw / 2);
    pic.rotation.y = Math.PI / 2;
    add(pic);
  }

  // Bedside table + lamp + books
  const BS = ZONES.bedside;
  const bsTop = 0.56;
  kit.box([BS.x0, bsTop - 0.03, BS.z0], [BS.x1, bsTop, BS.z1], { all: 'furnitureLight' });
  kit.box([BS.x0 + 0.02, 0.06, BS.z0 + 0.01], [BS.x1 - 0.02, bsTop - 0.03, BS.z1 - 0.01], { all: 'furnitureLight', pz: 'paint' });
  kit.box([BS.x0 + 0.03, 0, BS.z0 + 0.02], [BS.x1 - 0.03, 0.06, BS.z1 - 0.02], { all: 'furniture' });
  solid(BS.x0, BS.x1, BS.z0, BS.z1, bsTop);

  function tableLamp(x, y, z, baseHex, shadeTone, scale = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    const base = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(0.085, 0.03), new THREE.Vector2(0.09, 0.09),
      new THREE.Vector2(0.06, 0.17), new THREE.Vector2(0.022, 0.21), new THREE.Vector2(0.014, 0.24), new THREE.Vector2(0, 0.24),
    ], 24), ceramic(baseHex, 0.3));
    add(base, g);
    const shadeMat = new THREE.MeshStandardMaterial({
      map: fabricTexture('shade' + shadeTone.join(), shadeTone, 0.1), roughness: 0.9, side: THREE.DoubleSide,
      emissive: new THREE.Color(1.0, 0.6, 0.3), emissiveIntensity: 0,
    });
    interior(shadeMat);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.19, 32, 1, true), shadeMat);
    shade.position.y = 0.36;
    g.add(shade);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), bulbMat);
    bulb.position.y = 0.33;
    g.add(bulb);
    root.add(g);
    return { shadeMat, bulbMat, pos: new THREE.Vector3(x, y + 0.34 * scale, z) };
  }
  const bedLamp = tableLamp(BS.x0 + 0.17, bsTop, BS.z0 + 0.18, 0x48b3ad, C.cream, 0.9);
  // ================= Bookshelf (north wall) =================
  const SH = ZONES.shelf;
  const shelves = [0.06, 0.5, 0.93, 1.36, SH.top - 0.03];
  kit.box([SH.x0, 0, SH.z0], [SH.x0 + 0.03, SH.top, SH.z1], { all: 'furnitureLight' });
  kit.box([SH.x1 - 0.03, 0, SH.z0], [SH.x1, SH.top, SH.z1], { all: 'furnitureLight' });
  kit.box([SH.x0, 0, SH.z0], [SH.x1, SH.top, SH.z0 + 0.015], { all: 'paint' });
  for (const y of shelves) kit.box([SH.x0 + 0.03, y - 0.03, SH.z0], [SH.x1 - 0.03, y, SH.z1], { all: 'furnitureLight' });
  solid(SH.x0, SH.x1, SH.z0, SH.z1, SH.top);

  // ================= Kitchen corner (north-east) =================
  const K = ZONES.kitchen;
  kit.box([K.x0, 0.08, K.z0], [K.x1, K.top - 0.045, K.z1 - 0.02], { all: 'paint' });
  kit.box([K.x0 + 0.02, 0, K.z0], [K.x1 - 0.02, 0.08, K.z1 - 0.06], { all: 'furniture' });
  kit.box([K.x0 - 0.02, K.top - 0.045, K.z0], [K.x1, K.top, K.z1 + 0.03], { all: 'furniture' });
  // cabinet door lines + knobs
  const nDoors = 4;
  for (let i = 1; i < nDoors; i++) {
    const x = K.x0 + ((K.x1 - K.x0) * i) / nDoors;
    kit.box([x - 0.006, 0.12, K.z1 - 0.022], [x + 0.006, K.top - 0.08, K.z1 - 0.012], { all: 'furniture' });
  }
  for (let i = 0; i < nDoors; i++) {
    const x = K.x0 + ((K.x1 - K.x0) * (i + 0.5)) / nDoors + (i % 2 ? -0.18 : 0.18);
    mesh(new THREE.SphereGeometry(0.018, 10, 8), M.metal, x, K.top - 0.2, K.z1 - 0.01);
  }
  solid(K.x0, K.x1, K.z0, K.z1, K.top);
  // open shelves either side of the back window
  const bw = HUT.backWindow;
  const shelfRuns = [[K.x0 + 0.02, bw.x0 - 0.14], [bw.x1 + 0.14, K.x1]];
  const cupCols = [0xe8705a, 0x3fa9a6, 0xf2c45a, 0xf6ead0, 0x7cc0de, 0xf09a8c];
  let ci = 0;
  for (const [a, b] of shelfRuns) {
    for (const y of [1.42, 1.8]) {
      kit.box([a, y - 0.025, -D], [b, y, -D + 0.24], { all: 'furnitureLight' });
      kit.box([a + 0.04, y - 0.12, -D], [a + 0.06, y - 0.025, -D + 0.18], { all: 'furnitureLight' });
      kit.box([b - 0.06, y - 0.12, -D], [b - 0.04, y - 0.025, -D + 0.18], { all: 'furnitureLight' });
      for (let x = a + 0.1; x < b - 0.06; x += 0.13) {
        if (y < 1.5) { // cups and mugs
          const cup = mesh(new THREE.CylinderGeometry(0.04, 0.034, 0.09, 16), ceramic(cupCols[ci++ % cupCols.length]), x, y + 0.045, -D + 0.12);
          const h = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12), cup.material);
          h.position.set(0.045, 0, 0); cup.add(h);
        } else { // jars with lids
          const hgt = 0.12 + ((ci++ * 37) % 5) * 0.015;
          mesh(new THREE.CylinderGeometry(0.045, 0.045, hgt, 16), ceramic([0xf3e2b8, 0xd9a35a, 0xe9d7a0, 0xb8703a][ci % 4], 0.25), x, y + hgt / 2, -D + 0.12);
          mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 16), wicker, x, y + hgt + 0.011, -D + 0.12);
        }
      }
    }
  }
  // kettle
  {
    const kx = K.x0 + 0.35, kz = K.z0 + 0.32, ky = K.top;
    const enamel = ceramic(0x3fa9a6, 0.25);
    const body = mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.1, 0), new THREE.Vector2(0.115, 0.05), new THREE.Vector2(0.105, 0.13),
      new THREE.Vector2(0.06, 0.19), new THREE.Vector2(0.03, 0.2), new THREE.Vector2(0, 0.205),
    ], 24), enamel, kx, ky, kz);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.14, 10), enamel);
    spout.position.set(0.12, 0.13, 0); spout.rotation.z = -0.8; body.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 8, 16, Math.PI), M.metal);
    handle.position.set(0, 0.2, 0); body.add(handle);
    mesh(new THREE.SphereGeometry(0.018, 10, 8), M.metal, kx, ky + 0.215, kz);
  }
  // fruit basket
  {
    const fx = K.x0 + 1.05, fz = K.z0 + 0.3, fy = K.top;
    const bowl = mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.1, 0), new THREE.Vector2(0.16, 0.06), new THREE.Vector2(0.17, 0.09),
      new THREE.Vector2(0.16, 0.09), new THREE.Vector2(0.15, 0.065), new THREE.Vector2(0.09, 0.012), new THREE.Vector2(0, 0.012),
    ], 24), wicker, fx, fy, fz);
    bowl.material.side = THREE.DoubleSide;
    const fruit = [[0xf08a24, 0.045], [0xf08a24, 0.045], [0xf2d23c, 0.04], [0x8cc43c, 0.042], [0xe8503a, 0.042]];
    fruit.forEach(([hex, r], i) => {
      const a = (i / fruit.length) * Math.PI * 2;
      mesh(new THREE.SphereGeometry(r, 16, 12), ceramic(hex, 0.45), fx + Math.cos(a) * 0.075, fy + 0.07 + (i === 4 ? 0.05 : 0), fz + Math.sin(a) * 0.075);
    });
    const banana = mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 16, 1.6), ceramic(0xf4d24a, 0.5), fx, fy + 0.14, fz);
    banana.rotation.set(0.3, 0.4, 2.2);
  }
  // cutting board + herb pot on the counter / sill
  kit.box([K.x0 + 1.4, K.top, K.z0 + 0.12], [K.x0 + 1.75, K.top + 0.022, K.z0 + 0.38], { all: 'furnitureLight' });

  // ================= Desk zone + photo wall (east wall) =================
  const DK = ZONES.desk;
  kit.box([DK.x0, DK.top - 0.04, DK.z0], [DK.x1, DK.top, DK.z1], { all: 'furniture' });
  for (const [lx, lz] of [[DK.x0 + 0.04, DK.z0 + 0.04], [DK.x1 - 0.04, DK.z0 + 0.04], [DK.x0 + 0.04, DK.z1 - 0.04], [DK.x1 - 0.04, DK.z1 - 0.04]]) {
    kit.box([lx - 0.03, 0, lz - 0.03], [lx + 0.03, DK.top - 0.04, lz + 0.03], { all: 'furniture' });
  }
  kit.box([DK.x0 + 0.02, DK.top - 0.14, DK.z0 + 0.05], [DK.x0 + 0.05, DK.top - 0.04, DK.z1 - 0.05], { all: 'furniture' });
  kit.box([DK.x0 + 0.01, DK.top - 0.13, DK.z0 + 0.35], [DK.x0 + 0.03, DK.top - 0.05, DK.z1 - 0.35], { all: 'furnitureLight' });
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8).rotateX(Math.PI / 2), M.metal, DK.x0 - 0.005, DK.top - 0.09, (DK.z0 + DK.z1) / 2);
  solid(DK.x0, DK.x1, DK.z0, DK.z1, DK.top);
  // chair with a coral cushion, facing the wall
  {
    const chair = new Kit();
    chair.uvScale.set('furniture', 0.8);
    const cs = 0.44, ch = 0.45;
    for (const [lx, lz] of [[-cs / 2 + 0.03, -cs / 2 + 0.03], [cs / 2 - 0.03, -cs / 2 + 0.03], [-cs / 2 + 0.03, cs / 2 - 0.03], [cs / 2 - 0.03, cs / 2 - 0.03]]) {
      chair.box([lx - 0.022, 0, lz - 0.022], [lx + 0.022, ch, lz + 0.022], { all: 'furniture' });
    }
    chair.box([-cs / 2, ch, -cs / 2], [cs / 2, ch + 0.03, cs / 2], { all: 'furniture' });
    for (const lx of [-cs / 2 + 0.03, cs / 2 - 0.03]) chair.box([lx - 0.022, ch, cs / 2 - 0.05], [lx + 0.022, 0.95, cs / 2 - 0.01], { all: 'furniture' });
    for (const y of [0.64, 0.78, 0.9]) chair.box([-cs / 2 + 0.03, y - 0.03, cs / 2 - 0.045], [cs / 2 - 0.03, y + 0.03, cs / 2 - 0.015], { all: 'furniture' });
    const g = chair.build(M);
    const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.05, 0.4, 3, 0.02), mat({ map: stripeTexture('chairCushion', [C.coral, C.pink], 6), roughness: 0.95 }));
    cushion.position.y = ch + 0.055;
    add(cushion, g);
    g.position.set(DK.x0 - 0.38, 0, (DK.z0 + DK.z1) / 2 - 0.05);
    g.rotation.y = -Math.PI / 2 + 0.2;
    g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    root.add(g);
    circle(DK.x0 - 0.38, (DK.z0 + DK.z1) / 2 - 0.05, 0.24, 0.95);
  }
  const deskLamp = tableLamp(DK.x1 - 0.2, DK.top, DK.z0 + 0.2, 0xf2b84b, C.cream, 0.85);
  {
    const mug = mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.1, 20), ceramic(0xf6ead0, 0.3), DK.x0 + 0.2, DK.top + 0.05, DK.z1 - 0.28);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 8, 16), mug.material);
    handle.position.set(0, 0, 0.045); handle.rotation.y = Math.PI / 2; mug.add(handle);
    mesh(new THREE.CircleGeometry(0.037, 20).rotateX(-Math.PI / 2), ceramic(0x7a4220, 0.1), DK.x0 + 0.2, DK.top + 0.088, DK.z1 - 0.28);
    const nb = mesh(new THREE.BoxGeometry(0.24, 0.016, 0.3), ceramic(0x3fa9a6, 0.7), DK.x0 + 0.3, DK.top + 0.008, DK.z0 + 0.62);
    nb.rotation.y = 0.15;
    const pg = mesh(new THREE.BoxGeometry(0.22, 0.01, 0.28), M.white, DK.x0 + 0.3, DK.top + 0.019, DK.z0 + 0.62);
    pg.rotation.y = 0.13;
    mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 14), ceramic(0xe8705a, 0.4), DK.x1 - 0.12, DK.top + 0.05, DK.z1 - 0.12);
    for (let i = 0; i < 4; i++) {
      const p = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), ceramic([0xf2c45a, 0x3fa9a6, 0xe8705a, 0x7cc0de][i]), DK.x1 - 0.12 + (i - 1.5) * 0.012, DK.top + 0.13, DK.z1 - 0.12);
      p.rotation.z = (i - 1.5) * 0.12;
    }
  }

  // Photo wall: a big cork board on the east wall above the desk (polaroids face -x).
  const PW = ZONES.photoWall;
  const pbw = PW.z1 - PW.z0, pbh = PW.y1 - PW.y0, pbz = (PW.z0 + PW.z1) / 2, pby = (PW.y0 + PW.y1) / 2;
  const corkMat = mat({ map: corkTexture(), roughness: 0.95 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.02, pbh, pbw), corkMat);
  board.position.set(W - 0.012, pby, pbz);
  board.receiveShadow = true;
  root.add(board);
  kit.box([W - 0.035, PW.y0 - 0.04, PW.z0 - 0.04], [W, PW.y0, PW.z1 + 0.04], { all: 'furnitureLight' });
  kit.box([W - 0.035, PW.y1, PW.z0 - 0.04], [W, PW.y1 + 0.04, PW.z1 + 0.04], { all: 'furnitureLight' });
  kit.box([W - 0.035, PW.y0, PW.z0 - 0.04], [W, PW.y1, PW.z0], { all: 'furnitureLight' });
  kit.box([W - 0.035, PW.y0, PW.z1], [W, PW.y1, PW.z1 + 0.04], { all: 'furnitureLight' });
  const photoGroup = new THREE.Group();
  photoGroup.position.set(W - 0.024, pby, pbz);
  photoGroup.rotation.y = -Math.PI / 2; // local +x → world +z, local +z → world -x (into the room)
  root.add(photoGroup);
  const paperMat = mat({ color: 0xfbf8f0, roughness: 0.85 });
  const clipMat = mat({ color: 0xe2c08e, roughness: 0.7 });
  const twineMat = mat({ color: 0xc8a676, roughness: 1 });
  const tackMat = mat({ color: 0xe8705a, roughness: 0.35 });
  const decoMats = { flower: mat({ map: paperTexture('flower'), roughness: 0.85 }), sketch: mat({ map: paperTexture('sketch'), roughness: 0.85 }), postcard: mat({ map: paperTexture('postcard'), roughness: 0.7 }), leaf: mat({ map: paperTexture('leaf'), roughness: 0.85 }), shell: mat({ map: paperTexture('shell'), roughness: 0.85 }) };
  const paperGeo = new THREE.BoxGeometry(0.27, 0.32, 0.003);
  const photoGeo = new THREE.PlaneGeometry(0.236, 0.236);
  const decoGeo = new THREE.BoxGeometry(0.2, 0.25, 0.002);
  // a little wooden clothes-peg: two jaws and a spring
  const clipGeo = mergeGeometries([
    new THREE.BoxGeometry(0.011, 0.058, 0.006).translate(0, 0, -0.0035),
    new THREE.BoxGeometry(0.011, 0.058, 0.006).translate(0, 0, 0.0035),
  ]);
  const tackGeo = new THREE.SphereGeometry(0.011, 10, 8).scale(1, 1, 0.6);
  let photoTextures = [];
  const SLOTS = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) SLOTS.push([-0.68 + c * 0.34, 0.25 - r * 0.5]);
  // A fixed pool of photo materials (one per slot), made now so they get the room environment like every
  // other interior material; setPhotos only swaps their textures (a placeholder keeps USE_MAP constant).
  const blankTex = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
  blankTex.colorSpace = THREE.SRGBColorSpace;
  blankTex.needsUpdate = true;
  const photoMats = SLOTS.map(() => mat({ map: blankTex, roughness: 0.5 }));
  // Few photos sit big in the middle of the board; the grid fills up to 2 × 5 as days go by.
  function layoutFor(n) {
    const rows = n <= 3 ? 1 : 2, cols = Math.ceil(n / rows);
    const scale = n === 1 ? 2.1 : n <= 3 ? 1.4 : n <= 6 ? 1.1 : 1;
    const dx = 0.34 * Math.max(scale, 1), dy = 0.5;
    const out = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols), c = i % cols;
      const inRow = Math.min(cols, n - r * cols);
      out.push([(c - (inRow - 1) / 2) * dx, rows === 1 ? 0.02 : (0.25 - r * dy), scale]);
    }
    return out;
  }

  // Corner keepsakes, always there (pinned, a little crooked): the board looks complete with or without photos.
  {
    const corner = new THREE.Group();
    corner.position.copy(photoGroup.position);
    corner.rotation.copy(photoGroup.rotation);
    for (const [kind, x, y, rz, sc] of [['flower', -0.8, -0.4, 0.09, 0.85], ['postcard', 0.8, -0.42, -0.07, 0.8]]) {
      const card = new THREE.Mesh(decoGeo, decoMats[kind]);
      card.position.set(x, y, 0.0015);
      card.rotation.z = rz;
      card.scale.setScalar(sc);
      card.castShadow = card.receiveShadow = true;
      const tack = new THREE.Mesh(tackGeo, tackMat);
      tack.position.set(0, 0.105, 0.006);
      card.add(tack);
      corner.add(card);
    }
    root.add(corner);
  }

  // A length of twine across the board at height y (gentle sag), with little nails at the ends.
  function twine(y) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(-0.9 + 1.8 * t, y - 0.03 * Math.sin(Math.PI * t), 0.008)); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0025, 4), twineMat);
    photoGroup.add(tube);
    for (const x of [-0.9, 0.9]) { const n = new THREE.Mesh(tackGeo, clipMat); n.position.set(x, y, 0.006); n.scale.setScalar(0.6); photoGroup.add(n); }
    return (x) => y - 0.03 * Math.sin(Math.PI * (x + 0.9) / 1.8); // the twine's height at x
  }
  // something hung from the twine by a peg: the item's top edge sits at the peg
  function hang(item, x, lineY, halfH, tilt) {
    const g = new THREE.Group();
    g.position.set(x, lineY, 0.012);
    g.rotation.z = tilt;
    item.position.y = -halfH + 0.012;
    g.add(item);
    const clip = new THREE.Mesh(clipGeo, clipMat);
    clip.position.set(0, 0, 0.004);
    clip.castShadow = true;
    g.add(clip);
    g.userData.clip = clip;
    photoGroup.add(g);
    return g;
  }

  function setPhotos(images) {
    for (const t of photoTextures) t.dispose();
    photoTextures = [];
    for (const pm of photoMats) pm.map = blankTex;
    photoGroup.traverse((o) => { if (o.geometry && o.geometry.type === 'TubeGeometry') o.geometry.dispose(); });
    photoGroup.clear();
    const list = images.slice(-SLOTS.length);
    const rand = mulberry32(5);
    const lay = layoutFor(list.length);
    // one twine per row of photos, just above their tops
    const lines = new Map();
    const lineFor = (sy, sc) => {
      const y = +(sy + 0.16 * sc + 0.02).toFixed(3);
      if (!lines.has(y)) lines.set(y, twine(y));
      return lines.get(y);
    };
    list.forEach((img, i) => {
      const newest = i === list.length - 1;
      const [sx, sy, scBase] = lay[i];
      const sc = scBase * (newest && list.length > 1 ? 1.08 : 1);
      const at = lineFor(sy, scBase);
      const item = new THREE.Group();
      item.scale.setScalar(sc);
      const paper = new THREE.Mesh(paperGeo, paperMat);
      paper.castShadow = true;
      paper.receiveShadow = true;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      photoTextures.push(tex);
      const pm = photoMats[i];
      pm.map = tex;
      const photo = new THREE.Mesh(photoGeo, pm);
      photo.position.set(0, 0.026, 0.0017);
      photo.receiveShadow = true;
      item.add(paper, photo);
      const x = sx + (rand() - 0.5) * 0.02;
      const g = hang(item, x, at(x), 0.16 * sc, (rand() - 0.5) * 0.08);
      g.position.z += newest ? 0.004 : i * 0.0003;
      g.userData.photo = true;
    });
    // With an empty or nearly empty board, a few small paper keepsakes hang on the twine too.
    const keep = list.length === 0 ? [['sketch', -0.48], ['leaf', 0.0], ['shell', 0.5]] : list.length <= 2 ? [['sketch', -0.72], ['shell', 0.72]] : [];
    if (keep.length) {
      const at = list.length ? [...lines.values()][0] : lineFor(0.02, 1.0);
      for (const [kind, x] of keep) {
        const card = new THREE.Mesh(decoGeo, decoMats[kind]);
        card.castShadow = card.receiveShadow = true;
        hang(card, x, at(x), 0.125, (rand() - 0.5) * 0.12);
      }
    }
  }

  // ================= Window seat (under the big sea window) =================
  const S = ZONES.seat;
  const wo = HUT.window;
  kit.box([S.x0, 0.06, S.z0], [S.x1, S.top - 0.04, D], { all: 'furnitureLight', pz: null });
  kit.box([S.x0, 0, S.z0 + 0.04], [S.x1, 0.06, D], { all: 'furniture' });
  kit.box([S.x0, S.top - 0.04, S.z0 - 0.03], [S.x1, S.top, D], { all: 'beam' });
  for (let i = 1; i < 4; i++) {
    const x = S.x0 + ((S.x1 - S.x0) * i) / 4;
    kit.box([x - 0.012, 0.1, S.z0 - 0.004], [x + 0.012, S.top - 0.08, S.z0], { all: 'furniture' });
  }
  solid(S.x0, S.x1, S.z0 - 0.03, D, S.top);
  {
    const pad = mesh(new RoundedBoxGeometry(S.x1 - S.x0 - 0.04, 0.09, S.z1 - S.z0 - 0.02, 3, 0.035),
      mat({ map: stripeTexture('seatPad', [C.turquoise, C.cream, C.turquoise, C.butter], 12), roughness: 0.95 }), (S.x0 + S.x1) / 2, S.top + 0.045, (S.z0 + D) / 2);
    // back cushions leaning on the wall under the sill
    const backs = [[-2.55, 'cushionCoral'], [-1.8, 'cushionTurq'], [-1.05, 'cushionHoney'], [-0.4, 'cushionCoral']];
    const cmats = {
      cushionCoral: mat({ map: stripeTexture('cushionCoral', [C.coral, C.cream], 10), roughness: 0.95 }),
      cushionTurq: fabric('cushionTurq', C.turquoise, 0.1),
      cushionHoney: fabric('cushionHoney', C.honey, 0.1),
    };
    for (const [x, key] of backs) {
      const c = mesh(pillowGeo, cmats[key], x, S.top + 0.24, D - 0.12);
      c.scale.set(0.85, 1.15, 0.9);
      c.rotation.set(-1.25, 0, (x * 7) % 0.2 - 0.1);
    }
    // folded blanket at the west end + a book
    const blanket = mesh(new RoundedBoxGeometry(0.42, 0.12, 0.36, 3, 0.04), mat({ map: stripeTexture('blanket', [C.pink, C.cream, C.coral, C.cream], 14), roughness: 1 }), S.x0 + 0.32, S.top + 0.15, S.z0 + 0.22);
    blanket.rotation.y = 0.15;
    const book = mesh(new THREE.BoxGeometry(0.15, 0.025, 0.21), ceramic(0x7cc0de, 0.7), S.x1 - 0.45, S.top + 0.105, S.z0 + 0.2);
    book.rotation.y = -0.5;
  }
  // flowers on the window sill
  const potMat = ceramic(0xd9795a, 0.85);
  const potGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0.1, 0.11), new THREE.Vector2(0.115, 0.13),
    new THREE.Vector2(0.115, 0.15), new THREE.Vector2(0.1, 0.15), new THREE.Vector2(0.09, 0.13), new THREE.Vector2(0, 0.13),
  ], 20);
  const leafMat = mat({ map: leafClusterTexture('leavesIn', [74, 150, 60]), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.65 });
  const leafy2 = (m) => { m.onBeforeCompile = (sh) => patchFoliage(sh); m.customProgramCacheKey = () => 'ls-leaf-in'; return m; };
  leafy2(leafMat);
  const flowerMats = [ceramic(0xf2705e, 0.6), ceramic(0xf7f2e4, 0.6), ceramic(0xf6a33c, 0.6)];
  function leafy(count, radius, droop, seed, scale = 1) {
    const g = new THREE.Group();
    const rand = mulberry32(seed);
    const card = new THREE.PlaneGeometry(0.28 * scale, 0.28 * scale);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(card, leafMat);
      const a = rand() * Math.PI * 2, r = rand() * radius;
      m.position.set(Math.cos(a) * r, 0.12 + rand() * 0.12 - (r / radius) * droop, Math.sin(a) * r);
      m.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 1.6, a, (rand() - 0.5) * 1.0);
      m.scale.setScalar(0.7 + rand() * 0.6);
      m.castShadow = true;
      g.add(m);
    }
    return mergeChildren(g);
  }
  function flowerPot(x, y, z, seed, flowerMat, s = 0.7) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    add(new THREE.Mesh(potGeo, potMat), g);
    g.add(leafy(10, 0.12, 0, seed, 0.8));
    const rand = mulberry32(seed + 5);
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), flowerMat);
      const a = rand() * Math.PI * 2, r = rand() * 0.1;
      f.position.set(Math.cos(a) * r, 0.25 + rand() * 0.08, Math.sin(a) * r);
      f.scale.set(1, 0.6, 1);
      g.add(f);
    }
    mergeChildren(g);
    root.add(g);
  }
  flowerPot(wo.x0 + 0.25, wo.sill, D + 0.03, 11, flowerMats[0]);
  flowerPot(wo.x1 - 0.3, wo.sill, D + 0.03, 12, flowerMats[1], 0.6);
  flowerPot(bw.x0 + 0.2, bw.sill, -D - 0.04, 13, flowerMats[2], 0.55); // herbs on the kitchen window sill
  mesh(new THREE.SphereGeometry(0.05, 14, 10).scale(1.3, 0.7, 1), ceramic(0xf7dcc8, 0.5), (wo.x0 + wo.x1) / 2 + 0.2, wo.sill + 0.03, D + 0.02); // a shell

  // ================= The lived-in layer: books, kitchenware, candles, textiles, house plants =================
  const decor = createDecor({ root, M, solid, circle, kit });
  // monthly albums on the eye-level shelf row (its left part is kept free in decor.js)
  const albumShelf = createAlbumShelf({ x0: SH.x0 + 0.035, x1: SH.x0 + 0.8, y: shelves[3], z0: SH.z0 + 0.015, z1: SH.z1 });
  root.add(albumShelf.group);
  const extras = createRoomExtras({ root, circle, shared });

  // ================= Hanging plants =================
  function hangingPlant(x, z, hang, seed) {
    const g = new THREE.Group();
    const topY = HUT.height - 0.02;
    g.position.set(x, topY, z);
    const swing = new THREE.Group();
    g.add(swing);
    // cord up to the sloping ceiling
    const ceilY = HUT.height + (W + HUT.wall - Math.abs(x)) * Math.tan(HUT.pitch) - topY;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, ceilY, 5), M.rope);
    cord.position.y = ceilY / 2;
    g.add(cord);
    const potY = -hang;
    const pot = new THREE.Mesh(potGeo, potMat);
    pot.position.y = potY;
    pot.castShadow = true;
    swing.add(pot);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const top = new THREE.Vector3(0, 0, 0), bot = new THREE.Vector3(Math.cos(a) * 0.1, potY + 0.14, Math.sin(a) * 0.1);
      const len = top.distanceTo(bot);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, len, 5), M.rope);
      rope.position.copy(top).add(bot).multiplyScalar(0.5);
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
      swing.add(rope);
    }
    decor.hangingLeaves(swing, potY, seed);
    root.add(g);
    return swing;
  }
  // hung where nobody walks: over the window seat ends, over the kitchen counter, by the bed
  const swings = [
    hangingPlant(wo.x0 - 0.22, D - 0.3, 0.75, 31),
    hangingPlant(wo.x1 + 0.2, D - 0.3, 0.6, 35),
    hangingPlant((bw.x0 + bw.x1) / 2, K.z0 + 0.42, 0.5, 47),
  ];

  // ================= String lights: swags along the beam nearest the window, and over the bed =================
  const stringBulbs = [];
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  stringBulbs.push(bulbMat);
  const bulbSpots = [];
  const wireMat = mat({ color: 0x3a3026, roughness: 0.8 });
  const bulbGeo = new THREE.SphereGeometry(0.02, 10, 8).scale(1, 1.25, 1);
  function stringLights(pts, n) {
    const curve = new THREE.CatmullRomCurve3(pts);
    add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, 0.004, 4), wireMat));
    const im = new THREE.InstancedMesh(bulbGeo, bulbMat, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const p = curve.getPointAt((i + 0.5) / n);
      m4.makeTranslation(p.x, p.y - 0.025, p.z);
      im.setMatrixAt(i, m4);
      bulbSpots.push(new THREE.Vector3(p.x, p.y - 0.025, p.z));
    }
    root.add(im);
  }
  {
    const beamZ = ZONES.beams[2] - 0.09, y0 = HUT.height - 0.19;
    const pts = [];
    const swags = 3, perSwag = 9;
    for (let s = 0; s < swags; s++) {
      const xa = -W + 0.15 + ((2 * W - 0.3) * s) / swags, xb = -W + 0.15 + ((2 * W - 0.3) * (s + 1)) / swags;
      for (let i = 0; i <= perSwag; i++) {
        if (s > 0 && i === 0) continue;
        const t = i / perSwag;
        pts.push(new THREE.Vector3(xa + (xb - xa) * t, y0 - 0.32 * Math.sin(Math.PI * t), beamZ));
      }
    }
    stringLights(pts, 30);
    // over the bed: draped in two shallow swags along the wall above the headboard
    const bp = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      bp.push(new THREE.Vector3(B.x0 + 0.05 + (B.x1 - B.x0 + 0.25) * t, 1.42 - 0.12 * Math.abs(Math.sin(t * Math.PI * 2)), -D + 0.03));
    }
    stringLights(bp, 18);
    // along the top of the photo board
    const PWz0 = ZONES.photoWall.z0, PWz1 = ZONES.photoWall.z1, PWy1 = ZONES.photoWall.y1;
    const pp = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pp.push(new THREE.Vector3(W - 0.05, PWy1 + 0.03 - 0.07 * Math.abs(Math.sin(t * Math.PI * 3)), PWz0 - 0.02 + (PWz1 - PWz0 + 0.04) * t));
    }
    stringLights(pp, 16);
  }

  // ================= Curtains (vertex-animated sheer) at the big window =================
  const rodY = wo.top + 0.12;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, wo.x1 - wo.x0 + 0.5, 8).rotateZ(Math.PI / 2), M.metal);
  rod.position.set((wo.x0 + wo.x1) / 2, rodY, D - 0.08);
  root.add(rod);
  const curtainUniforms = { uTime: shared.uTime, uWind: shared.uWind };
  const curtainMat = interior(new THREE.MeshStandardMaterial({
    map: fabricTexture('curtain', [252, 249, 242], 0.12),
    transparent: true, opacity: 0.6, side: THREE.DoubleSide, roughness: 0.9,
    depthWrite: false,
  }));
  curtainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, curtainUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nattribute float aFree;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float fr = aFree * aFree;
float gust = 0.55 + 0.45 * sin(uTime * 0.37 + aPhase) * sin(uTime * 0.23 + 1.3);
float billow = (0.07 + 0.05 * sin(uTime * 1.3 + position.x * 5.0 + aPhase)) * fr * uWind * gust;
transformed.z -= billow;
transformed.x += 0.025 * fr * uWind * sin(uTime * 0.9 + position.y * 3.0 + aPhase);
transformed.y += 0.02 * fr * uWind * gust;`);
  };
  curtainMat.customProgramCacheKey = () => 'ls-curtain';
  const curtainH = rodY - 0.06 - (wo.sill - 0.06);
  for (const [cx, w, ph] of [[wo.x0 + 0.2, 0.62, 0], [wo.x1 - 0.2, 0.62, 2.1]]) {
    const g = new THREE.PlaneGeometry(w, curtainH, 18, 22);
    const p = g.attributes.position;
    const free = new Float32Array(p.count), phase = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      free[i] = (curtainH / 2 - y) / curtainH;
      phase[i] = ph;
      p.setZ(i, 0.03 * Math.sin((x / w) * Math.PI * 8) * (0.6 + 0.4 * free[i]));
    }
    g.setAttribute('aFree', new THREE.BufferAttribute(free, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.computeVertexNormals();
    const c = new THREE.Mesh(g, curtainMat);
    c.position.set(cx, rodY - 0.06 - curtainH / 2, D - 0.09);
    c.renderOrder = 5;
    root.add(c);
  }

  // Soft halos around the string bulbs and the lamp shades (evening only).
  const bulbGlow = createGlow(bulbSpots, { size: 0.12, color: new THREE.Color(1, 0.62, 0.3) });
  const lampGlow = createGlow([bedLamp.pos.clone().add(new THREE.Vector3(0, 0.02, 0)), deskLamp.pos.clone().add(new THREE.Vector3(0, 0.02, 0))], { size: 0.9, color: new THREE.Color(1, 0.66, 0.36) });
  root.add(bulbGlow.points, lampGlow.points);

  const furniture = kit.build(kitMats);
  root.add(furniture);
  for (const o of furniture.children) { o.castShadow = true; o.receiveShadow = true; }

  // ================= Light =================
  // Sky light through the big sea window: one-sided area light facing into the room (High only —
  // area lights are shaded for every lit pixel). The other openings' daylight comes from the warm room
  // environment (roomenv.js), which already has bright windows in it.
  const winLight = new THREE.RectAreaLight(0xffffff, 0, wo.x1 - wo.x0, wo.top - wo.sill);
  winLight.position.set((wo.x0 + wo.x1) / 2, (wo.sill + wo.top) / 2, D - 0.01);
  winLight.lookAt(winLight.position.x, winLight.position.y, -10);
  winLight.visible = QUALITY.areaLight;
  // Warm bounce from the sunlit patch on the floor (follows the sun): a soft point light just above it.
  const bounce = new THREE.PointLight(0xffc890, 0, 5.5, 1.6);
  bounce.position.set(0, 0.35, 0);
  root.add(winLight, bounce);

  // Lamps (warm) and the string-light glow. Always present; intensity 0 by day (no recompiles).
  const bedLight = new THREE.PointLight(0xffa860, 0, 8, 2);
  // (the light sits a little in front of each lamp, so the wall right behind it isn't a hot spot)
  bedLight.position.copy(bedLamp.pos).add(new THREE.Vector3(0.12, 0.04, 0.3));
  const deskLight = new THREE.PointLight(0xffb070, 0, 9, 2);
  deskLight.position.copy(deskLamp.pos).add(new THREE.Vector3(-0.32, 0.04, 0.05));
  deskLight.shadow.mapSize.set(512, 512);
  deskLight.shadow.camera.near = 0.05;
  deskLight.shadow.bias = -0.002;
  deskLight.shadow.autoUpdate = false;
  deskLight.castShadow = QUALITY.lampShadow;
  const stringLight = new THREE.PointLight(0xff9a50, 0, 9, 1.6);
  stringLight.position.set(0, HUT.height - 0.45, ZONES.beams[2] - 0.3);
  root.add(bedLight, deskLight, stringLight);

  const sunLocal = new THREE.Vector3();
  const _warmBulb = new THREE.Color(1, 0.62, 0.3);
  // ================= Month → album: the wall's polaroids gather and fly to the shelf =================
  // stageFold(images, key): the board shows that month's photos and its album waits off the shelf;
  // startFold(onDone): ~2.6 s — the polaroids unclip one by one and gather into a neat stack in front of the
  // board, the stack becomes the album (it grows round them), and the album glides in a soft arc to its
  // place on the shelf. skipFold() jumps to the end. Driven from update(dt), so it pauses with the app.
  const fold = { stage: null, t: 0, cards: [], flyer: null, holder: null, onDone: null, active: false, from: null };
  const _fm = new THREE.Matrix4(), _fp = new THREE.Vector3(), _fq = new THREE.Quaternion(), _fs = new THREE.Vector3();
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  function stageFold(images, key) {
    endFold(false);
    setPhotos(images);
    const holder = albumShelf.holderFor(key);
    if (holder) holder.visible = false;
    fold.stage = { key, holder };
  }
  function startFold(onDone) {
    if (!fold.stage || fold.active) return false;
    const { holder } = fold.stage;
    fold.cards = photoGroup.children.filter((g) => g.userData.photo).map((g, i, all) => {
      // the peg stays on the twine; the polaroid lifts off
      const clip = g.userData.clip;
      if (clip) photoGroup.attach(clip);
      return { g, i, n: all.length, p0: g.position.clone(), r0: g.rotation.z, s0: g.children[0].scale.x };
    });
    fold.t = 0; fold.onDone = onDone; fold.active = true; fold.holder = holder;
    // the album that will fly: a copy of the (hidden) one on the shelf
    if (holder) {
      const m = holder.children[0];
      fold.flyer = new THREE.Mesh(m.geometry, m.material);
      fold.flyer.castShadow = true;
      root.add(fold.flyer);
      fold.flyer.visible = false;
      root.updateMatrixWorld(true);
      // start: in front of the board, cover facing into the room; end: its place on the shelf
      const start = new THREE.Vector3(0, 0.1, 0.52);
      photoGroup.localToWorld(start); root.worldToLocal(start);
      _fm.copy(root.matrixWorld).invert().multiply(m.matrixWorld).decompose(_fp, _fq, _fs);
      fold.from = { p: start, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2 + STACK_TURN, 0)), to: _fp.clone(), tq: _fq.clone() };
    }
    return true;
  }
  function endFold(callDone = true) {
    if (!fold.active && !fold.stage) return;
    if (fold.flyer) { root.remove(fold.flyer); fold.flyer = null; }
    if (fold.holder) fold.holder.visible = true;
    else if (fold.stage?.holder) fold.stage.holder.visible = true;
    const done = fold.onDone;
    Object.assign(fold, { stage: null, active: false, cards: [], holder: null, onDone: null, t: 0 });
    if (callDone && done) done();
  }
  const STACK = new THREE.Vector3(0, -0.06, 0.5), STACK_TURN = 0.45; // (turned a little toward the room)
  function updateFold(dt) {
    if (!fold.active) return;
    fold.t += dt;
    const t = fold.t;
    // 1) gather (0 – 1.25 s): each polaroid lifts off in turn and floats into the stack
    for (const c of fold.cards) {
      const d = (c.i / Math.max(1, c.n - 1)) * 0.45;
      const k = ease((t - d) / 0.8);
      const lift = Math.sin(Math.PI * k) * 0.12;
      // (a loosely squared stack: each one a touch off from the last)
      const fx = (c.i % 3 - 1) * 0.012, fy = ((c.i * 7) % 5 - 2) * 0.006;
      c.g.position.set(
        THREE.MathUtils.lerp(c.p0.x, STACK.x + fx, k),
        THREE.MathUtils.lerp(c.p0.y, STACK.y + 0.16 + fy, k) + lift * 0.4,
        THREE.MathUtils.lerp(c.p0.z, STACK.z + c.i * 0.004, k) + lift,
      );
      c.g.rotation.z = THREE.MathUtils.lerp(c.r0, (c.i % 2 ? 0.05 : -0.04), k);
      c.g.rotation.y = STACK_TURN * k;
      // 2) into the album (1.25 – 1.65 s): the stack shrinks into the growing book
      const s = 1 - ease((t - 1.25) / 0.4);
      c.g.children[0].scale.setScalar(c.s0 * Math.max(s, 0.001));
      c.g.visible = s > 0.01;
    }
    const F = fold.flyer, A = fold.from;
    if (F && A) {
      const grow = ease((t - 1.15) / 0.45);
      const fly = ease((t - 1.7) / 1.0);
      F.visible = grow > 0.01;
      F.position.lerpVectors(A.p, A.to, fly);
      F.position.y += Math.sin(Math.PI * fly) * 0.35;
      F.quaternion.slerpQuaternions(A.q, A.tq, fly);
      F.scale.setScalar(THREE.MathUtils.lerp(0.4, 1, grow) * (1 + 0.06 * Math.sin(Math.PI * fly)));
    }
    if (t >= 2.75) endFold(true);
  }

  const FLOOR_TINT = new THREE.Color(1.0, 0.72, 0.46);
  const wc = new THREE.Vector3((wo.x0 + wo.x1) / 2, (wo.sill + wo.top) / 2, D);
  const wwc = new THREE.Vector3(-W, (HUT.westWindow.sill + HUT.westWindow.top) / 2, (HUT.westWindow.z0 + HUT.westWindow.z1) / 2);
  let lampLevel = 0, shadowTimer = 0, firstUpdate = true;
  return {
    group: root,
    lamp: deskLight,
    // the lamp whose light also spills outside round the hut (toon.js outdoorLights)
    spillLight: stringLight,
    setPhotos,
    setAlbums: albumShelf.setAlbums,
    stageFold,
    startFold,
    skipFold: () => endFold(true),
    get foldActive() { return fold.active; },
    get foldStaged() { return !!fold.stage && !fold.active; },
    // world position of the photo board's centre (to know when it is in view)
    photoWallCenter: (out = new THREE.Vector3()) => photoGroup.getWorldPosition(out),
    pickAlbum: albumShelf.pick,
    hoverAlbum: albumShelf.hover,
    photoSlots: SLOTS.length,
    setLampShadow(on) { deskLight.castShadow = on; deskLight.shadow.needsUpdate = true; },
    areaLights: [winLight],
    setAreaLight(on) { winLight.visible = on; },
    get lampLevel() { return lampLevel; },
    // skyColor/skyLevel: daylight at the openings; sun: { dir (world, toward the sun), color, intensity };
    // lampOn: bool; doorOpen: 0..1
    update(dt, t, { skyColor, skyLevel, sun, lampOn, doorOpen, wind, near = true, date = null, viewPx = 1600, fov = 66 }) {
      // lamps fade on/off gently, but the very first frame starts as it should be (no dark room on arrival)
      if (firstUpdate) { lampLevel = lampOn ? 1 : 0; firstUpdate = false; }
      updateFold(dt);
      lampLevel += ((lampOn ? 1 : 0) - lampLevel) * Math.min(1, dt * 2);
      const L = lampLevel;
      bedLight.intensity = 6.5 * L;
      deskLight.intensity = 7.5 * L;
      stringLight.intensity = 6 * L;
      // lamp shadow: redraw a few times a second while lit (the room barely moves)
      shadowTimer -= dt;
      if (L > 0.01 && shadowTimer <= 0) { deskLight.shadow.needsUpdate = true; shadowTimer = 0.5; }
      for (const lp of [bedLamp, deskLamp]) {
        lp.shadeMat.emissiveIntensity = 1.4 * L;
        lp.bulbMat.color.setRGB(1, 0.72, 0.42).multiplyScalar(0.25 + 4 * L);
      }
      for (const m of stringBulbs) m.color.setRGB(1, 0.9, 0.74).lerp(_warmBulb, L).multiplyScalar(0.75 + 2.8 * L);
      decor.update(dt, t, { lampLevel: L, date, viewPx, fov });
      extras.update(dt, t, { lampLevel: L, viewPx, fov });
      INDOOR_PLANT_LIFT.value = 0.015 + 0.11 * L;
      bulbGlow.update(t, 0.35 * L, viewPx, fov);
      lampGlow.update(t, 0.22 * L, viewPx, fov);

      winLight.color.copy(skyColor);
      winLight.intensity = skyLevel;
      // sun patch bounce: where the sun through the big (south) or west window lands on the floor
      sunLocal.copy(sun.dir);
      const up = smoothstep(0.0, 0.06, sunLocal.y);
      const enterS = smoothstep(0.0, 0.25, sunLocal.z) * up;
      const enterW = smoothstep(0.0, 0.25, -sunLocal.x) * up * 0.55; // smaller window
      const enter = Math.max(enterS, enterW);
      if (enter > 0.001) {
        const c = enterS >= enterW ? wc : wwc;
        const tt = c.y / Math.max(sunLocal.y, 0.05);
        const px = THREE.MathUtils.clamp(c.x - tt * sunLocal.x, -W + 0.9, W - 0.9);
        const pz = THREE.MathUtils.clamp(c.z - tt * sunLocal.z, -D + 0.7, D - 0.7);
        bounce.position.set(px, 0.35, pz);
      }
      bounce.color.copy(sun.color).multiply(FLOOR_TINT);
      bounce.intensity = sun.intensity * enter * 0.55;
      swings.forEach((s, i) => {
        s.rotation.z = 0.025 * wind * Math.sin(t * 0.7 + i * 2);
        s.rotation.x = 0.02 * wind * Math.sin(t * 0.53 + i);
        s.rotation.y = 0.15 * Math.sin(t * 0.2 + i * 3);
      });
    },
  };
}
