// The lived-in layer of the room: books with real spines, mugs, jars, a teapot, bread, candles, a wall
// clock, a straw hat and a tote on hooks, a ukulele, baskets of towels and blankets, a pouf, rugs, and
// proper house plants (monstera, a tall bird-of-paradise, trailing pothos, succulents).
// Everything small is merged into a handful of meshes (one vertex-coloured material per finish, one book
// atlas), so hundreds of objects cost a few draw calls. Hut-local coordinates, y up from the floor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUT, ZONES } from './layout.js';
import { interior, patchFoliage } from './materials.js';
import { bookAtlasTexture, BOOK_ATLAS, leafTexture, clockFaceTexture, wovenTexture, braidedRugTexture, fabricTexture, woodTexture, pictureTexture, paperTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { createGlow } from './glow.js';

const W = HUT.w / 2, D = HUT.d / 2;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function mat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

// Collects geometries (+ per-piece colour) into one merged mesh.
class Batch {
  constructor() { this.geos = []; }
  add(geo, matrix, color = 0xffffff) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
    return this;
  }
  build(material, { cast = true } = {}) {
    if (!this.geos.length) return null;
    const mesh = new THREE.Mesh(mergeGeometries(this.geos), material);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    return mesh;
  }
}

// --- reusable small geometries ---
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const G = {
  mug: lathe([[0, 0], [0.036, 0], [0.04, 0.005], [0.042, 0.09], [0.038, 0.09], [0.036, 0.012], [0, 0.012]]),
  mugHandle: new THREE.TorusGeometry(0.024, 0.007, 6, 12, Math.PI * 1.2),
  coffee: new THREE.CircleGeometry(0.035, 16).rotateX(-Math.PI / 2),
  jar: lathe([[0, 0], [0.042, 0], [0.046, 0.01], [0.046, 0.1], [0.038, 0.115], [0.038, 0.125], [0, 0.125]]),
  lid: new THREE.CylinderGeometry(0.041, 0.041, 0.018, 16),
  tin: new THREE.CylinderGeometry(0.038, 0.038, 0.12, 16),
  plate: lathe([[0, 0], [0.09, 0], [0.11, 0.012], [0.112, 0.016], [0.1, 0.016], [0.08, 0.006], [0, 0.006]], 24),
  candle: new THREE.CylinderGeometry(0.022, 0.024, 1, 14),
  candleJar: lathe([[0, 0], [0.04, 0], [0.042, 0.005], [0.044, 0.085], [0.041, 0.085], [0.038, 0.01], [0, 0.01]], 18),
  pot: lathe([[0, 0], [0.06, 0], [0.075, 0.09], [0.085, 0.1], [0.085, 0.115], [0.075, 0.115], [0.07, 0.1], [0, 0.1]], 18),
  bigPot: lathe([[0, 0], [0.13, 0], [0.165, 0.26], [0.18, 0.28], [0.18, 0.31], [0.165, 0.31], [0.155, 0.28], [0, 0.27]], 24),
  soil: new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
  sphere: new THREE.SphereGeometry(1, 14, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  stem: new THREE.CylinderGeometry(0.006, 0.009, 1, 5).translate(0, 0.5, 0),
  shell: new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  torus: new THREE.TorusGeometry(1, 0.3, 8, 18),
};

// A leaf card: base at the origin, tip at +y (1 m), gently cupped and arched. Scale it into place.
function leafCard(arch = 0.18, cup = 0.12) {
  const g = new THREE.PlaneGeometry(1, 1, 3, 5).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, -arch * y * y + cup * x * x * 4 * (0.3 + y));
  }
  g.computeVertexNormals();
  return g;
}
const LEAF = { flat: leafCard(0.08, 0.06), arched: leafCard(0.3, 0.1), droop: leafCard(0.55, 0.08) };

export function createDecor({ root, M, solid, circle, kit }) {
  const mat = (o) => interior(new THREE.MeshStandardMaterial(o));
  const glossy = mat({ vertexColors: true, roughness: 0.32 });
  const matte = mat({ vertexColors: true, roughness: 0.85 });
  const wickerTex = woodTexture({ key: 'wicker', boards: 10, tone: [214, 172, 112], weather: 0, seed: 33, gap: 0.03 });
  const wicker = mat({ map: wickerTex, roughness: 0.9, vertexColors: true });
  const bookMat = mat({ map: bookAtlasTexture(), roughness: 0.75 });
  const B = { glossy: new Batch(), matte: new Batch(), wicker: new Batch(), books: new Batch() };

  // ---------- Books ----------
  // Box with per-face UVs into the atlas: spine at local +z, covers at ±x, pages on top/bottom/front (-z).
  function bookGeo(w, h, d, cell) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const A = BOOK_ATLAS, cu0 = (cell * A.cell) / 1024;
    const spine = [cu0 + 7 / 1024, cu0 + A.cell / 1024, 0.5, 1];
    const cover = [cu0 + 1 / 1024, cu0 + 6 / 1024, 0.52, 0.98];
    const pages = [0.02, 0.48, 0.02, 0.48];
    const faces = [cover, cover, pages, pages, spine, pages];
    for (let f = 0; f < 6; f++) {
      const r = faces[f];
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, r[0] + uv.getX(i) * (r[1] - r[0]), r[2] + uv.getY(i) * (r[3] - r[2]));
      }
    }
    return g;
  }
  const brand = mulberry32(404);
  const book = (w, h, d, matrix) => B.books.add(bookGeo(w, h, d, Math.floor(brand() * BOOK_ATLAS.spines)), matrix);
  // a flat stack (spines toward `face` yaw)
  function bookStack(x, y, z, n, yaw = 0) {
    let yy = y;
    for (let i = 0; i < n; i++) {
      const w = 0.13 + brand() * 0.05, h = 0.022 + brand() * 0.018, d = 0.17 + brand() * 0.05;
      // lying down: the spine (local +z) faces outward after rotating the book onto its back
      book(d, h, w, mat4(x + (brand() - 0.5) * 0.015, yy + h / 2, z + (brand() - 0.5) * 0.015, 0, yaw + (brand() - 0.5) * 0.25 + Math.PI / 2, 0));
      yy += h;
    }
    return yy;
  }

  // Bookshelf rows (spines face the room, +z). Gaps hold little things.
  const SH = ZONES.shelf;
  const shelves = [0.06, 0.5, 0.93, 1.36];
  // (the eye-level row keeps its left part free for the monthly albums: albums.js)
  const ALBUM_ROW = 3, albumSpace = 0.76;
  shelves.forEach((yb, lv) => {
    let x = SH.x0 + 0.045 + (lv === ALBUM_ROW ? albumSpace : 0);
    const gapAt = SH.x0 + 0.25 + brand() * 0.55;
    while (x < SH.x1 - 0.07) {
      if (lv !== ALBUM_ROW && Math.abs(x - gapAt) < 0.11) { x += 0.22; continue; }
      const bw = 0.024 + brand() * 0.028, bh = 0.2 + brand() * 0.14, bd = 0.17 + brand() * 0.07;
      const lean = x > SH.x1 - 0.18 && brand() < 0.7 ? 0.22 : 0;
      book(bw, bh, bd, mat4(x + bw / 2 + Math.sin(lean) * bh / 2, yb + (bh / 2) * Math.cos(lean), SH.z0 + 0.025 + bd / 2, 0, 0, -lean));
      x += bw + 0.003;
      if (lean) break;
      if (brand() < 0.06) x += 0.03; // a little breathing room
    }
    // small things in the gap
    const gx = gapAt, gz = SH.z0 + 0.15;
    if (lv === ALBUM_ROW) return;
    if (lv === 0) { B.wicker.add(G.cyl, mat4(gx, yb + 0.09, gz, 0, 0, 0, 0.1, 0.18, 0.1), 0xffffff); }
    else if (lv === 1) { B.glossy.add(G.shell, mat4(gx, yb, gz, 0, 0.6, 0, 0.06, 0.035, 0.05), 0xf4d9c4); B.glossy.add(G.shell, mat4(gx + 0.08, yb, gz + 0.02, 0, 2, 0, 0.04, 0.025, 0.035), 0xf7e6d6); }
    else if (lv === 2) { B.glossy.add(G.jar, mat4(gx, yb, gz), 0xbfe0d8); B.glossy.add(G.lid, mat4(gx, yb + 0.134, gz), 0xc99a5e); }
    else { bookStack(gx, yb, gz, 3, 0); }
  });

  // ---------- Kitchenware ----------
  const ceramicCols = [0xf6ead0, 0xe8846c, 0x58b4ae, 0xf2c45a, 0x8cc0d8, 0xf3b8a4];
  function mug(x, y, z, col, yaw = 0, coffee = true) {
    const m = mat4(x, y, z, 0, yaw, 0);
    B.glossy.add(G.mug, m, col);
    B.glossy.add(G.mugHandle, m.clone().multiply(mat4(0.042, 0.048, 0, 0, 0, -Math.PI * 0.6)), col);
    if (coffee) B.glossy.add(G.coffee, m.clone().multiply(mat4(0, 0.075, 0)), 0x6b3a1e);
  }
  function jar(x, y, z, col, h = 1) {
    B.glossy.add(G.jar, mat4(x, y, z, 0, 0, 0, 1, h, 1), col);
    B.wicker.add(G.lid, mat4(x, y + 0.125 * h + 0.009, z), 0xffffff);
  }

  const K = ZONES.kitchen;
  const KT = K.top;
  // teapot
  {
    const x = 1.46, z = -2.22;
    const m = mat4(x, KT, z, 0, 0.5, 0);
    B.glossy.add(lathe([[0, 0], [0.06, 0], [0.085, 0.04], [0.088, 0.08], [0.07, 0.12], [0.03, 0.135], [0, 0.135]], 22), m, 0xf3b8a4);
    B.glossy.add(G.sphere, m.clone().multiply(mat4(0, 0.145, 0, 0, 0, 0, 0.018)), 0xf6ead0);
    B.glossy.add(new THREE.CylinderGeometry(0.008, 0.016, 0.09, 8), m.clone().multiply(mat4(0.1, 0.085, 0, 0, 0, -0.9)), 0xf3b8a4);
    B.glossy.add(new THREE.TorusGeometry(0.045, 0.008, 6, 12, Math.PI), m.clone().multiply(mat4(-0.085, 0.07, 0, 0, 0, Math.PI / 2)), 0xf3b8a4);
  }
  // tea tins, honey jar, spoon jar
  B.glossy.add(G.tin, mat4(1.6, KT + 0.06, -2.34), 0x3f8f8a);
  B.glossy.add(G.tin, mat4(1.68, KT + 0.05, -2.3, 0, 0, 0, 0.85, 0.8, 0.85), 0xe8846c);
  jar(1.62, KT, -2.07, 0xf0b448, 0.8);
  B.glossy.add(G.jar, mat4(0.94, KT, -2.32, 0, 0, 0, 0.9, 1, 0.9), 0xf6ead0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    B.matte.add(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), mat4(0.94 + Math.cos(a) * 0.012, KT + 0.17, -2.32 + Math.sin(a) * 0.012, Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), 0xc99a5e);
    B.matte.add(G.sphere, mat4(0.94 + Math.cos(a) * 0.03, KT + 0.28, -2.32 + Math.sin(a) * 0.03, 0, 0, 0, 0.018, 0.026, 0.008), 0xc99a5e);
  }
  // bread loaf on the cutting board
  B.matte.add(G.sphere, mat4(2.36, KT + 0.06, -2.19, 0, 0.3, 0, 0.13, 0.055, 0.07), 0xc98a4a);
  for (let i = 0; i < 3; i++) B.matte.add(G.box, mat4(2.29 + i * 0.07, KT + 0.105, -2.19, 0, 0.3, 0.4, 0.008, 0.01, 0.08), 0xe8c48a);
  // plate stack
  for (let i = 0; i < 5; i++) B.glossy.add(G.plate, mat4(2.74, KT + i * 0.017, -2.16), i % 2 ? 0xf6ead0 : 0xf2e2c4);
  B.glossy.add(G.mug, mat4(2.62, KT, -2.0, 0, 0, 0, 0.8), 0x58b4ae);
  // cups hanging from little hooks under the left open shelf
  for (let i = 0; i < 3; i++) {
    const x = 0.95 + i * 0.12, y = 1.42 - 0.13;
    B.matte.add(G.cyl, mat4(x, y + 0.062, -D + 0.08, 0, 0, 0, 0.004, 0.085, 0.004), 0x4a423a);
    mug(x, y - 0.06, -D + 0.08, ceramicCols[(i + 2) % ceramicCols.length], Math.PI / 2, false);
  }
  // tea towel draped over the counter front
  {
    const towelMat = mat({ map: wovenTexture('towel', [[246, 238, 222], [246, 238, 222], [224, 112, 92], [246, 238, 222]], 12), roughness: 1, side: THREE.DoubleSide });
    const g = new THREE.PlaneGeometry(0.26, 0.62, 4, 24);
    const p = g.attributes.position;
    const zf = K.z1 + 0.03, top = KT + 0.003;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = (p.getY(i) + 0.31); // 0..0.62 along the towel
      let y, z;
      if (v < 0.16) { y = top; z = zf - 0.16 + v; }
      else if (v < 0.16 + 0.04 * Math.PI / 2) { const a = (v - 0.16) / 0.04; y = top - 0.04 * (1 - Math.cos(a)); z = zf + 0.04 * Math.sin(a); }
      else { y = top - 0.04 - (v - 0.16 - 0.04 * Math.PI / 2); z = zf + 0.04; }
      p.setXYZ(i, 2.05 + u + 0.01 * Math.sin(v * 30), y, z + 0.006 * Math.sin(u * 40 + v * 9));
    }
    g.computeVertexNormals();
    const towel = new THREE.Mesh(g, towelMat);
    towel.castShadow = towel.receiveShadow = true;
    root.add(towel);
  }

  // ---------- Bedside, desk, window seat, sill ----------
  const BS = ZONES.bedside, bsTop = 0.56;
  bookStack(-1.12, bsTop, -2.1, 3, 0.1);
  mug(-1.05, bsTop, -2.36, 0xf3b8a4, 2.4);
  const DK = ZONES.desk;
  bookStack(2.83, DK.top, 0.0, 3, -Math.PI / 2);
  const wo = HUT.window;
  mug(-0.86, wo.sill, D + 0.04, 0xf6ead0, 0.8);
  // a tea tray on the window seat: teapot, two cups, a little plate of biscuits
  {
    const S = ZONES.seat, ty = S.top + 0.09, tx = -1.42, tz = 2.08;
    kit.rbox('furnitureLight', [tx - 0.2, ty, tz - 0.14], [tx + 0.2, ty + 0.018, tz + 0.14], 0.008);
    kit.rbox('furnitureLight', [tx - 0.2, ty, tz - 0.14], [tx + 0.2, ty + 0.04, tz - 0.125], 0.005);
    kit.rbox('furnitureLight', [tx - 0.2, ty, tz + 0.125], [tx + 0.2, ty + 0.04, tz + 0.14], 0.005);
    const y = ty + 0.018;
    const m = mat4(tx - 0.08, y, tz, 0, 2.2, 0, 0.8);
    B.glossy.add(lathe([[0, 0], [0.06, 0], [0.085, 0.04], [0.088, 0.08], [0.07, 0.12], [0.03, 0.135], [0, 0.135]], 22), m, 0x58b4ae);
    B.glossy.add(G.sphere, m.clone().multiply(mat4(0, 0.145, 0, 0, 0, 0, 0.018)), 0xf6ead0);
    B.glossy.add(new THREE.CylinderGeometry(0.008, 0.016, 0.09, 8), m.clone().multiply(mat4(0.1, 0.085, 0, 0, 0, -0.9)), 0x58b4ae);
    B.glossy.add(new THREE.TorusGeometry(0.045, 0.008, 6, 12, Math.PI), m.clone().multiply(mat4(-0.085, 0.07, 0, 0, 0, Math.PI / 2)), 0x58b4ae);
    mug(tx + 0.08, y, tz - 0.06, 0xf6ead0, 0.4);
    mug(tx + 0.12, y, tz + 0.06, 0xe8846c, 2.0);
    B.glossy.add(G.plate, mat4(tx + 0.0, y, tz + 0.08, 0, 0, 0, 0.6), 0xf6ead0);
    for (let i = 0; i < 3; i++) B.matte.add(G.cyl, mat4(tx + (i - 1) * 0.03, y + 0.012, tz + 0.08 + (i % 2) * 0.015, 0, 0, 0.1 * i, 0.022, 0.008, 0.022), 0xd9a35a);
  }
  // shells along the sill (the beach comes indoors)
  for (const [x, s, c] of [[-1.25, 0.05, 0xf7dcc8], [-1.05, 0.035, 0xf4c8b0], [-0.98, 0.028, 0xfbeee0]]) {
    B.glossy.add(G.shell, mat4(x, wo.sill, D + 0.06, 0, x * 7, 0, s * 1.2, s * 0.6, s), c);
  }
  // a little starfish on the bookshelf's top
  {
    const sf = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.02 : 0.055; sf[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(sf, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    B.matte.add(g, mat4(-0.5, SH.top + 0.008, SH.z0 + 0.16, 0, 0.4, 0), 0xf0a070);
  }

  // ---------- Candles (flames glow in the evening) ----------
  const flamePos = [];
  function candle(x, y, z, h = 0.1, inJar = false) {
    if (inJar) B.glossy.add(G.candleJar, mat4(x, y, z), 0xd8eee8);
    B.matte.add(G.candle, mat4(x, y + h / 2 + (inJar ? 0.008 : 0), z, 0, 0, 0, inJar ? 1.4 : 1, h, inJar ? 1.4 : 1), 0xfbf3e2);
    B.matte.add(G.cyl, mat4(x, y + h + 0.012 + (inJar ? 0.008 : 0), z, 0, 0, 0, 0.0015, 0.012, 0.0015), 0x2a2420);
    flamePos.push(new THREE.Vector3(x, y + h + 0.03 + (inJar ? 0.008 : 0), z));
  }
  candle(-1.72, wo.sill, D + 0.05, 0.06, true);
  candle(-1.55, wo.sill, D + 0.06, 0.045, true);
  candle(1.58, KT, -1.98, 0.13);
  candle(2.84, DK.top, 0.3 - 0.12, 0.08, true);
  candle(0.02, SH.top, SH.z0 + 0.14, 0.11);
  candle(-1.02, bsTop, -2.2, 0.05, true);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.28) });
  const flameU = { uTime: { value: 0 } };
  flameMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = flameU.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vFy;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float fph = instanceMatrix[3].x * 13.1 + instanceMatrix[3].z * 7.3;
float fl = 1.0 + 0.16 * sin(uTime * 11.0 + fph) * sin(uTime * 4.3 + fph * 1.7);
vFy = position.y;
transformed.y *= fl;
transformed.x += position.y * 0.25 * sin(uTime * 2.3 + fph) * max(position.y, 0.0) * 40.0 * 0.02;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFy;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * mix(vec3(1.25, 1.1, 0.9), vec3(1.0, 0.55, 0.2), smoothstep(-0.5, 1.0, vFy)), opacity );');
  };
  flameMat.customProgramCacheKey = () => 'ls-flame';
  const flameGeo = new THREE.SphereGeometry(1, 10, 8);
  { const p = flameGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - Math.max(y, 0) * 0.75)); p.setZ(i, p.getZ(i) * (1 - Math.max(y, 0) * 0.75)); } }
  flameGeo.scale(0.011, 0.026, 0.011);
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, flamePos.length);
  flamePos.forEach((p, i) => flames.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  flames.visible = false;
  root.add(flames);
  const candleGlow = createGlow(flamePos, { size: 0.2, color: new THREE.Color(1, 0.58, 0.26), flicker: 1 });
  root.add(candleGlow.points);

  // ---------- By the door: hooks with a straw hat and a tote, a basket of rolled towels ----------
  {
    const hy = 1.62, hz = D - 0.012;
    kit.rbox('beam', [2.08, hy - 0.04, hz - 0.025], [2.86, hy + 0.04, hz], 0.008);
    for (const x of [2.25, 2.5, 2.72]) B.matte.add(G.cyl, mat4(x, hy, hz - 0.05, Math.PI / 2, 0, 0, 0.01, 0.07, 0.01), 0x4a423a);
    // straw hat hanging flat against the wall (crown out)
    const strawTex = woodTexture({ key: 'straw', boards: 24, tone: [226, 196, 132], weather: 0, seed: 71, gap: 0.05, vary: 0.4 });
    const straw = mat({ map: strawTex, roughness: 0.95, side: THREE.DoubleSide });
    const hat = new THREE.Group();
    const brim = new THREE.Mesh(lathe([[0.075, 0.0], [0.17, -0.012], [0.2, -0.03]], 28), straw);
    const crown = new THREE.Mesh(lathe([[0.0, 0.085], [0.06, 0.08], [0.075, 0.05], [0.078, 0.0]], 24), straw);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.022, 24, 1, true), mat({ color: 0xe0705a, roughness: 0.8, side: THREE.DoubleSide }));
    band.position.y = 0.012;
    hat.add(brim, crown, band);
    hat.rotation.x = -Math.PI / 2 + 0.12;
    hat.position.set(2.25, hy - 0.14, hz - 0.06);
    hat.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    root.add(hat);
    // tote bag (soft rounded body + strap)
    B.matte.add(new THREE.SphereGeometry(1, 16, 12), mat4(2.62, hy - 0.33, hz - 0.05, 0, 0, 0, 0.15, 0.2, 0.035), 0xe9dcc0);
    B.matte.add(G.box, mat4(2.62, hy - 0.37, hz - 0.086, 0, 0, 0, 0.16, 0.1, 0.004), 0x58b4ae);
    B.matte.add(new THREE.TorusGeometry(0.12, 0.008, 6, 20, Math.PI), mat4(2.62, hy - 0.2, hz - 0.05, 0, 0, Math.PI, 1, 1.4, 1), 0xd8c8a6);
    // basket with rolled towels between the window seat and the door
    const bx = 0.45, bz = 2.18;
    B.wicker.add(lathe([[0, 0], [0.16, 0], [0.19, 0.24], [0.2, 0.26], [0.18, 0.26], [0.17, 0.24], [0, 0.03]], 22), mat4(bx, 0, bz), 0xffffff);
    const towelTex = mat({ map: wovenTexture('towels', [[90, 176, 170], [246, 238, 222], [240, 180, 96], [246, 238, 222]], 6), roughness: 1 });
    const rolls = new THREE.Group();
    for (const [dx, dz, y, r] of [[-0.06, -0.04, 0.24, 0.05], [0.06, -0.03, 0.245, 0.048], [0.0, 0.07, 0.25, 0.05], [0.0, 0.0, 0.33, 0.045]]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.22, 18), towelTex);
      t.position.set(bx + dx, y, bz + dz);
      t.rotation.set(0, 0.6 + dx * 4, Math.PI / 2);
      t.castShadow = t.receiveShadow = true;
      rolls.add(t);
    }
    root.add(rolls);
    circle(bx, bz, 0.2, 0.42);
  }

  // ---------- Ukulele on the west wall (between the bed and the west window) ----------
  {
    const uk = new THREE.Group();
    const body = new THREE.Shape();
    body.moveTo(0, -0.17);
    body.bezierCurveTo(0.13, -0.17, 0.13, -0.02, 0.06, 0.0);
    body.bezierCurveTo(0.11, 0.04, 0.1, 0.13, 0, 0.13);
    body.bezierCurveTo(-0.1, 0.13, -0.11, 0.04, -0.06, 0.0);
    body.bezierCurveTo(-0.13, -0.02, -0.13, -0.17, 0, -0.17);
    const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 20 });
    const koa = mat({ map: woodTexture({ key: 'koa', boards: 2, tone: [196, 120, 64], weather: 0, seed: 81, gap: 0, vary: 0.3 }), roughness: 0.35 });
    const ukBody = new THREE.Mesh(bodyGeo, koa);
    uk.add(ukBody);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.03, 20), mat({ color: 0x2a1a10, roughness: 1 }));
    hole.position.set(0, 0.03, 0.061);
    uk.add(hole);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.025), koa);
    neck.position.set(0, 0.28, 0.035);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.025), koa);
    head.position.set(0, 0.46, 0.03);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.012), mat({ color: 0x3a2618 }));
    bridge.position.set(0, -0.09, 0.066);
    uk.add(neck, head, bridge);
    uk.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    uk.rotation.set(0, Math.PI / 2, 0.12);
    uk.position.set(-W + 0.012, 1.32, -0.17);
    root.add(uk);
  }

  // ---------- Wall clock above the bookshelf (hands follow the real time) ----------
  const clock = new THREE.Group();
  {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.035, 40).rotateX(Math.PI / 2), [mat({ color: 0xc99a5e, roughness: 0.5 }), mat({ map: clockFaceTexture(), roughness: 0.6 }), mat({ color: 0xc99a5e })]);
    face.material[1].map.center.set(0.5, 0.5);
    face.material[1].map.rotation = Math.PI / 2;
    clock.add(face);
    clock.position.set((SH.x0 + SH.x1) / 2, 2.3, -D + 0.02);
    root.add(clock);
  }
  const handMat = mat({ color: 0x3a2e26, roughness: 0.5 });
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.004).translate(0, 0.03, 0), handMat);
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.11, 0.004).translate(0, 0.045, 0), handMat);
  hourHand.position.z = 0.022; minHand.position.z = 0.026;
  clock.add(hourHand, minHand);

  // ---------- A small framed sketch on the east wall above the kitchen ----------
  {
    kit.rbox('furnitureLight', [W - 0.03, 1.32, -2.25], [W, 1.72, -1.93], 0.006);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.35), mat({ map: paperTexture('sketch'), roughness: 0.8 }));
    pic.position.set(W - 0.032, 1.52, -2.09);
    pic.rotation.y = -Math.PI / 2;
    root.add(pic);
    // and a little seascape over the bookshelf's left
    kit.rbox('furnitureLight', [-0.98, 1.95, -D], [-0.68, 2.19, -D + 0.03], 0.006);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), mat({ map: pictureTexture('pictureSmall', 9), roughness: 0.6 }));
    sea.position.set(-0.83, 2.07, -D + 0.032);
    root.add(sea);
  }

  // ---------- Textiles: braided rug, bed runner, pouf, basket of blankets ----------
  const R = ZONES.rug;
  {
    // a soft braided disc: concentric ridges in the geometry, fuzzy braid in the texture
    const NR = 40, NT = 120;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= NR; i++) {
      const r = (i / NR) * R.r;
      const rn = r / R.r;
      const ridge = 0.004 * Math.pow(Math.sin(((rn / 0.072) % 1) * Math.PI), 0.6);
      const edge = rn > 0.97 ? (1 - rn) / 0.03 : 1;
      for (let k = 0; k <= NT; k++) {
        const a = (k / NT) * Math.PI * 2;
        pos.push(Math.cos(a) * r, (0.008 + ridge) * edge + 0.001, Math.sin(a) * r);
        uv.push(0.5 + Math.cos(a) * rn * 0.5, 0.5 - Math.sin(a) * rn * 0.5);
      }
    }
    for (let i = 0; i < NR; i++) for (let k = 0; k < NT; k++) {
      const a = i * (NT + 1) + k, b = a + NT + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const rug = new THREE.Mesh(g, mat({ map: braidedRugTexture(), roughness: 1 }));
    rug.position.set(R.x, 0, R.z);
    rug.receiveShadow = true;
    root.add(rug);
  }
  {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.008, 1.2), mat({ map: wovenTexture('runner', [[236, 214, 172], [210, 120, 96], [236, 214, 172], [96, 160, 156], [236, 214, 172]], 15), roughness: 1 }));
    runner.position.set(-1.16, 0.004, -1.4);
    runner.receiveShadow = true;
    root.add(runner);
    // fringe
    for (const z of [-2.0, -0.8]) for (let i = 0; i < 16; i++) B.matte.add(G.box, mat4(-1.44 + i * 0.037, 0.003, z + (z < -1 ? -0.025 : 0.025), 0, 0, 0, 0.006, 0.004, 0.05), 0xe8d8b8);
  }
  {
    // pouf on the rug near the window seat
    const pouf = new THREE.Mesh(new THREE.SphereGeometry(0.27, 28, 16), mat({ map: wovenTexture('pouf', [[240, 180, 96], [232, 200, 150], [240, 180, 96], [214, 132, 108]], 18), roughness: 1 }));
    pouf.scale.set(1, 0.6, 1);
    pouf.position.set(-1.12, 0.16, 1.18);
    pouf.castShadow = pouf.receiveShadow = true;
    root.add(pouf);
    B.matte.add(G.torus, mat4(-1.12, 0.27, 1.18, Math.PI / 2, 0, 0, 0.05, 0.05, 0.05), 0xd88a5a);
    circle(-1.12, 1.18, 0.27, 0.42);
    // basket of blankets under the west window, by the bed's foot
    const bx = -2.66, bz = 1.02; // (moved for the reading nook)
    B.wicker.add(lathe([[0, 0], [0.18, 0], [0.21, 0.32], [0.22, 0.34], [0.2, 0.34], [0.19, 0.32], [0, 0.03]], 22), mat4(bx, 0, bz), 0xffffff);
    const blanketMat = mat({ map: wovenTexture('blanketKnit', [[126, 170, 160], [242, 228, 204]], 10), roughness: 1 });
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), blanketMat);
    bl.scale.set(1.1, 0.55, 1.0);
    bl.position.set(bx, 0.36, bz);
    bl.castShadow = bl.receiveShadow = true;
    root.add(bl);
    const fold = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.2), blanketMat);
    fold.position.set(bx + 0.2, 0.22, bz + 0.02); fold.rotation.z = -0.2;
    root.add(fold);
    circle(bx, bz, 0.22, 0.45);
  }

  // ---------- Plants ----------
  const leafMats = {};
  const leafMat = (kind, base, tip) => {
    const key = kind + base + tip;
    if (!leafMats[key]) {
      const m = mat({ map: leafTexture(kind, base, tip), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55 });
      m.onBeforeCompile = (sh) => patchFoliage(sh);
      m.customProgramCacheKey = () => 'ls-leaf-in';
      leafMats[key] = m;
    }
    return leafMats[key];
  };
  const heart = leafMat('heart', [84, 156, 78], [176, 214, 116]);
  const heartGold = leafMat('heart', [100, 166, 80], [206, 222, 130]);
  const monsteraM = leafMat('monstera', [34, 98, 52], [86, 156, 84]);
  const longM = leafMat('long', [44, 112, 70], [120, 176, 104]);
  const roundM = leafMat('round', [40, 104, 64], [104, 160, 96]);
  // per-material leaf batches (static plants), plus the hanging ones handled by callers
  const leafBatches = new Map();
  const leafB = (m) => { if (!leafBatches.has(m)) leafBatches.set(m, new Batch()); return leafBatches.get(m); };
  // place a leaf: base at p, pointing along (yaw, tilt from vertical), size s, a twist
  function leaf(batch, x, y, z, yaw, tilt, s, kind = LEAF.arched, roll = 0) {
    batch.add(kind, mat4(x, y, z, tilt, yaw, roll, s * 0.8, s, s * 0.8));
  }

  function pot(x, y, z, col, big = false) {
    B.glossy.add(big ? G.bigPot : G.pot, mat4(x, y, z), col);
    B.matte.add(G.soil, mat4(x, y + (big ? 0.27 : 0.098), z, 0, 0, 0, big ? 0.16 : 0.07), 0x3a2a1e);
  }

  // Monstera in the south-east corner by the door
  function monstera(x, z, seed) {
    const r = mulberry32(seed);
    B.wicker.add(lathe([[0, 0], [0.15, 0], [0.19, 0.3], [0.2, 0.32], [0, 0.32]], 22), mat4(x, 0, z), 0xffffff);
    B.matte.add(G.soil, mat4(x, 0.3, z, 0, 0, 0, 0.18), 0x3a2a1e);
    const lb = leafB(monsteraM);
    for (let i = 0; i < 11; i++) {
      const yaw = (i / 11) * Math.PI * 2 + r() * 0.5;
      const len = 0.45 + r() * 0.55;
      const lean = 0.25 + r() * 0.5;
      const ex = x + Math.sin(yaw) * Math.sin(lean) * len, ez = z + Math.cos(yaw) * Math.sin(lean) * len, ey = 0.3 + Math.cos(lean) * len;
      // stem
      const dir = new THREE.Vector3(ex - x, ey - 0.3, ez - z);
      const L = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      B.matte.add(G.stem, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.3, z), q, new THREE.Vector3(1.3, L, 1.3)), 0x4d8a46);
      leaf(lb, ex, ey, ez, yaw, 0.9 + r() * 0.5, 0.56 + r() * 0.2, LEAF.arched, (r() - 0.5) * 0.6);
    }
    circle(x, z, 0.3, 1.2);
  }
  // Tall bird-of-paradise style leaves
  function tallPlant(x, z, seed) {
    const r = mulberry32(seed);
    pot(x, 0, z, 0xf3ece0, true);
    const lb = leafB(longM);
    for (let i = 0; i < 9; i++) {
      const yaw = (i / 9) * Math.PI * 2 + r() * 0.6;
      const h = 0.55 + r() * 0.7, lean = 0.08 + r() * 0.25;
      const ex = x + Math.sin(yaw) * lean * h, ez = z + Math.cos(yaw) * lean * h, ey = 0.28 + h;
      B.matte.add(G.stem, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.28, z), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ex - x, h, ez - z).normalize()), new THREE.Vector3(1.6, Math.hypot(ex - x, h, ez - z), 1.6)), 0x4d8a46);
      leaf(lb, ex, ey, ez, yaw, 0.25 + r() * 0.35, 0.5 + r() * 0.25, LEAF.arched, (r() - 0.5) * 0.5);
    }
    circle(x, z, 0.24, 1.4);
  }
  // Rubber plant: upright stems with round leaves along them
  function roundPlant(x, z, seed) {
    const r = mulberry32(seed);
    pot(x, 0, z, 0x58b4ae, true);
    const lb = leafB(roundM);
    for (let s = 0; s < 4; s++) {
      const sx = x + (r() - 0.5) * 0.14, sz = z + (r() - 0.5) * 0.14, h = 0.55 + r() * 0.45;
      B.matte.add(G.stem, mat4(sx, 0.28, sz, (r() - 0.5) * 0.15, 0, (r() - 0.5) * 0.15, 1.5, h, 1.5), 0x5a6a3a);
      for (let k = 0; k < 9; k++) {
        const t = 0.2 + (k / 9) * 0.85;
        leaf(lb, sx, 0.28 + h * t, sz, k * 2.4 + s, 0.8 + r() * 0.6, 0.2 + (1 - t) * 0.08, LEAF.arched, (r() - 0.5));
      }
    }
    circle(x, z, 0.22, 1.1);
  }
  // Succulent rosette in a little pot
  function succulent(x, y, z, seed, col = 0xf3ece0) {
    const r = mulberry32(seed);
    pot(x, y, z, col);
    const tones = [0x8fb89a, 0x9cc4a8, 0x7fae96];
    for (let ring = 0; ring < 3; ring++) {
      const n = 6 + ring * 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.4;
        const tilt = 1.25 - ring * 0.4;
        const len = 0.05 - ring * 0.012;
        const m = mat4(x + Math.sin(a) * 0.01 * (3 - ring), y + 0.1, z + Math.cos(a) * 0.01 * (3 - ring), tilt, a, 0, 0.016, len, 0.008);
        B.glossy.add(G.sphere, m.multiply(mat4(0, 0.6, 0)), tones[(i + ring) % 3]);
      }
    }
    if (r() < 0.5) B.glossy.add(G.sphere, mat4(x, y + 0.115, z, 0, 0, 0, 0.012), 0xf4a8a0);
  }
  // Pothos vines: heart leaves along drooping strands from a point
  function vines(batch, x, y, z, count, maxLen, seed, spreadDir = null) {
    const r = mulberry32(seed);
    for (let v = 0; v < count; v++) {
      const a = spreadDir ?? r() * Math.PI * 2;
      const a2 = a + (r() - 0.5) * 1.2;
      const len = maxLen * (0.4 + r() * 0.6);
      const n = Math.max(3, Math.round(len / 0.07));
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1);
        const out = 0.05 + 0.1 * Math.min(1, t * 3);
        const px = x + Math.sin(a2) * out + Math.sin(t * 9 + v) * 0.015, pz = z + Math.cos(a2) * out + Math.cos(t * 7 + v) * 0.015;
        const py = y - t * len;
        leaf(batch, px, py, pz, a2 + (r() - 0.5) * 1.6, 1.7 + (r() - 0.5) * 0.9, 0.11 * (1 - t * 0.35) * (0.8 + r() * 0.4), LEAF.flat, (r() - 0.5) * 0.8);
      }
    }
  }

  monstera(W - 0.4, D - 0.42, 301);
  tallPlant(-W + 0.36, 1.56, 302);
  roundPlant(W - 0.34, 0.92, 303);
  succulent(2.55, DK.top, 0.33, 311, 0xe8846c);
  succulent(HUT.backWindow.x1 - 0.16, HUT.backWindow.sill, -D - 0.04, 312, 0xf6ead0);
  succulent(-0.6, SH.top, SH.z0 + 0.14, 313, 0x58b4ae);
  // pothos on top of the bookshelf, trailing down its right side
  pot(0.3, SH.top, SH.z0 + 0.15, 0xf2c45a);
  vines(leafB(heartGold), 0.33, SH.top + 0.12, SH.z0 + 0.15, 6, 1.0, 321, Math.PI / 2 + 0.3);
  for (let i = 0; i < 10; i++) leaf(leafB(heartGold), 0.3 + Math.sin(i * 2.4) * 0.06, SH.top + 0.11, SH.z0 + 0.15 + Math.cos(i * 2.4) * 0.06, i * 2.4, 0.9 + (i % 3) * 0.2, 0.08);

  // ---------- Build ----------
  const meshes = [];
  for (const [m, b] of [[glossy, B.glossy], [matte, B.matte], [wicker, B.wicker], [bookMat, B.books]]) {
    const mesh = b.build(m);
    if (mesh) { root.add(mesh); meshes.push(mesh); }
  }
  for (const [m, b] of leafBatches) { const mesh = b.build(m); if (mesh) root.add(mesh); }

  // Helpers the room uses for its hanging plants (pothos leaves instead of generic cards).
  function hangingLeaves(swing, potY, seed) {
    const b = new Batch();
    vines(b, 0, potY + 0.1, 0, 9, 0.85, seed);
    for (let i = 0; i < 22; i++) leaf(b, Math.sin(i * 2.4) * 0.07, potY + 0.11, Math.cos(i * 2.4) * 0.07, i * 2.4, 0.7 + (i % 5) * 0.22, 0.12);
    const mesh = b.build(heart);
    swing.add(mesh);
  }

  return {
    hangingLeaves,
    update(dt, t, { lampLevel, date, viewPx, fov }) {
      flameU.uTime.value = t;
      candleGlow.update(t, 0.7 * lampLevel, viewPx, fov);
      flames.visible = lampLevel > 0.02;
      flameMat.color.setRGB(1, 0.6, 0.26).multiplyScalar(0.5 + 9 * lampLevel);
      if (date) {
        const h = date.getHours() % 12 + date.getMinutes() / 60, mi = date.getMinutes() + date.getSeconds() / 60;
        hourHand.rotation.z = -(h / 12) * Math.PI * 2;
        minHand.rotation.z = -(mi / 60) * Math.PI * 2;
      }
    },
  };
}
