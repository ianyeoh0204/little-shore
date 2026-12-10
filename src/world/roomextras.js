// More charm for the room: a reading nook by the west window (a round rattan chair with a cushion and a
// knitted throw, an arc floor lamp, a little stack of books and a mug), a fluffy rug by the bed, a ginger
// cat asleep on the window seat (it breathes), a paper star lantern over the rug, woven wall plates by the
// door, a jar of fairy lights on the sill and a twinkling strand over the nook, a shell garland under the
// curtain rod. Lamps/fairy lights glow in the evening (emissive + soft halos, no extra real lights).
// Hut-local coordinates (the room's root), y up from the floor.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUT, ZONES } from './layout.js';
import { interior } from './materials.js';
import { woodTexture, wovenTexture, fabricTexture } from './textures.js';
import { createGlow } from './glow.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';

const W = HUT.w / 2, D = HUT.d / 2;
const v3 = makeValue3(12);
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}
function vc(geo, color, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (matrix) g.applyMatrix4(matrix);
  const c = new THREE.Color(color), n = g.attributes.position.count, own = g.attributes.color, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r * (own ? own.getX(i) : 1), c.g * (own ? own.getY(i) : 1), c.b * (own ? own.getZ(i) : 1)], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function lump(r, seed, amp = 0.12, detail = 3) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + amp * fbm3(v3, x * 1.4 + seed, y * 1.4, z * 1.4, 3); p.setXYZ(i, x * k * r, y * k * r, z * k * r); }
  g.computeVertexNormals();
  return g;
}

export function createRoomExtras({ root, circle, shared }) {
  const mat = (o) => interior(new THREE.MeshStandardMaterial(o));
  const matte = mat({ vertexColors: true, roughness: 0.85 });
  const gloss = mat({ vertexColors: true, roughness: 0.35 });
  const wicker = mat({ map: woodTexture({ key: 'wicker', boards: 10, tone: [214, 172, 112], weather: 0, seed: 33, gap: 0.03 }), roughness: 0.9, vertexColors: true, side: THREE.DoubleSide });
  const knit = mat({ map: wovenTexture('throwKnit', [[244, 168, 150], [250, 236, 214], [244, 168, 150], [120, 196, 186]], 12), roughness: 1, vertexColors: true, side: THREE.DoubleSide });
  const B = { matte: [], gloss: [], wicker: [], knit: [] };
  const lampShadeMat = mat({ color: 0xf2c45a, roughness: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color(1, 0.6, 0.25), emissiveIntensity: 0 });
  const add = (k, geo, color, m) => B[k].push(vc(geo, color, m));
  const glowSpots = [], fairy = [];
  const rand = mulberry32(17);

  // ================= Reading nook by the west window =================
  {
    const cx = -2.38, cz = 0.22, yaw = -Math.PI / 2 + 0.35; // facing the room, a little toward the sea window
    // papasan: a wide woven bowl on a ring base
    add('wicker', new THREE.TorusGeometry(0.2, 0.03, 8, 20).rotateX(Math.PI / 2), 0xffffff, M(cx, 0.03, cz));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.28; add('wicker', new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), 0xffffff, M(cx + Math.cos(a) * 0.14, 0.17, cz + Math.sin(a) * 0.14, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5)); }
    const bowl = new THREE.SphereGeometry(0.52, 28, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.36);
    add('wicker', bowl, 0xffffff, M(cx, 0.74, cz, -0.42, yaw, 0, 1, 0.9, 1));
    add('wicker', new THREE.TorusGeometry(0.46, 0.035, 8, 32), 0xffffff, M(cx + Math.cos(-yaw) * -0.04, 0.6, cz, Math.PI / 2 - 0.42, yaw, 0, 1, 1, 0.9));
    // a fat round cushion and a throw pillow, a knitted blanket over the edge
    const cushion = lump(1, 3, 0.05);
    add('knit', cushion, 0xffffff, M(cx + 0.02, 0.44, cz, -0.42, yaw, 0, 0.42, 0.1, 0.42));
    add('matte', lump(1, 7, 0.08), 0xf2c45a, M(cx - 0.13, 0.62, cz + 0.1, -0.9, yaw + 0.3, 0.1, 0.16, 0.06, 0.14));
    add('matte', lump(1, 9, 0.08), 0x58b4ae, M(cx - 0.1, 0.6, cz - 0.16, -0.9, yaw - 0.4, -0.1, 0.14, 0.055, 0.12));
    const drape = new THREE.PlaneGeometry(0.5, 0.6, 6, 8);
    { const p = drape.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.06 * Math.sin(x * 9) + (y < 0 ? -y * 0.25 : 0)); } drape.computeVertexNormals(); }
    add('knit', drape, 0xffffff, M(cx + 0.36, 0.45, cz - 0.12, -0.1, yaw + Math.PI, 0.05));
    circle(cx, cz, 0.42, 0.9);
    // a stack of books on the floor with a mug on top
    let y = 0;
    [[0xe8846c, 0.035], [0x58b4ae, 0.03], [0xf2c45a, 0.04], [0xf6ead0, 0.028]].forEach(([c, h], i) => { add('matte', new THREE.BoxGeometry(0.22 - i * 0.01, h, 0.16), c, M(-1.55, y + h / 2, 0.38, 0, i * 0.3 - 0.4)); add('matte', new THREE.BoxGeometry(0.2 - i * 0.01, h * 0.8, 0.005), 0xfbf6ea, M(-1.55 + Math.sin(i * 0.3 - 0.4) * 0.081, y + h / 2, 0.38 + Math.cos(i * 0.3 - 0.4) * 0.081, 0, i * 0.3 - 0.4)); y += h; });
    add('gloss', new THREE.CylinderGeometry(0.038, 0.034, 0.09, 16), 0xf3b8a4, M(-1.56, y + 0.045, 0.36));
    add('gloss', new THREE.TorusGeometry(0.024, 0.007, 6, 12), 0xf3b8a4, M(-1.52, y + 0.045, 0.36, 0, 0, 0));
    circle(-1.55, 0.38, 0.14, 0.3);
    // arc floor lamp: a weighted base behind the chair, a curving brass stem, a dome shade over the seat
    const bx = -2.8, bz = 0.66;
    add('gloss', new THREE.CylinderGeometry(0.13, 0.15, 0.04, 20), 0x3a3430, M(bx, 0.02, bz));
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector3(bx + (cx - bx + 0.12) * Math.pow(t, 2.2), 0.04 + 1.75 * Math.sin(t * Math.PI * 0.62), bz + (cz - bz) * Math.pow(t, 2.2))); }
    add('gloss', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.012, 6), 0xd8a860);
    const tip = pts[pts.length - 1];
    const shade = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lampShadeMat);
    shade.position.set(tip.x, tip.y + 0.06, tip.z);
    shade.castShadow = true;
    root.add(shade);
    glowSpots.push({ p: new THREE.Vector3(tip.x, tip.y - 0.12, tip.z), s: 0.7 });
    circle(bx, bz, 0.12, 1.8);
  }

  // ================= A fluffy rug by the bed =================
  {
    const g = new THREE.CircleGeometry(1, 48);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const a = Math.atan2(y, x), r = Math.hypot(x, y); const k = 1 + 0.06 * Math.sin(a * 7) + 0.04 * Math.sin(a * 13 + 1); p.setXYZ(i, x * k, y * k * 0.62, 0.012 * (1 - r * r)); }
    g.computeVertexNormals();
    const fluffMat = mat({ map: fabricTexture('fluff', [250, 244, 232], 0.25), roughness: 1, vertexColors: true });
    const rug = new THREE.Mesh(vc(g, 0xffffff), fluffMat);
    rug.rotation.x = -Math.PI / 2;
    rug.rotation.z = 0.25;
    rug.position.set(-1.05, 0.012, -0.72);
    rug.scale.setScalar(0.55);
    rug.receiveShadow = true;
    root.add(rug);
  }

  // ================= A ginger cat asleep on the window seat =================
  const cat = new THREE.Group();
  {
    const S = ZONES.seat;
    const fur = (geo, base, m, stripes = true) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(m);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(base), cs = new THREE.Color(base).multiplyScalar(0.72), cb = new THREE.Color(0xfff1dc);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        let k = c.clone();
        if (stripes && Math.sin(x * 70 + y * 20) > 0.55) k = cs;
        if (y < 0.035) k = cb;
        col.set([k.r, k.g, k.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };
    const ginger = 0xf0a050;
    const body = fur(lump(1, 2, 0.05), ginger, M(0, 0.07, 0, 0, 0, 0, 0.19, 0.085, 0.14));
    const head = fur(lump(1, 5, 0.04), ginger, M(0.15, 0.075, 0.06, 0, 0.5, 0, 0.075, 0.065, 0.07));
    const ear = new THREE.ConeGeometry(0.028, 0.05, 4);
    const ears = [fur(ear, ginger, M(0.16, 0.14, 0.03, -0.3, 0, 0.4), false), fur(ear, ginger, M(0.2, 0.135, 0.09, 0.3, 0, -0.2), false)];
    const tailPts = [];
    for (let i = 0; i <= 12; i++) { const a = -0.4 + (i / 12) * 2.6; tailPts.push(new THREE.Vector3(Math.cos(a) * -0.2, 0.025, Math.sin(a) * 0.17 + 0.02)); }
    const tail = fur(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailPts), 24, 0.024, 8), ginger, new THREE.Matrix4());
    const nose = vc(new THREE.SphereGeometry(0.008, 6, 4), 0xe07a7a, M(0.215, 0.07, 0.1));
    const eyes = [vc(new THREE.BoxGeometry(0.018, 0.003, 0.003), 0x3a2a24, M(0.205, 0.09, 0.065, 0, 0.5, 0.2)), vc(new THREE.BoxGeometry(0.018, 0.003, 0.003), 0x3a2a24, M(0.22, 0.088, 0.105, 0, 0.5, -0.2))];
    const all = [body, head, ...ears, tail].map((g) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
    const catMesh = new THREE.Mesh(mergeGeometries([...all, nose, ...eyes]), mat({ vertexColors: true, roughness: 0.95 }));
    catMesh.castShadow = catMesh.receiveShadow = true;
    cat.add(catMesh);
    cat.position.set(S.x1 - 0.55, S.top + 0.09, S.z0 + 0.25);
    cat.rotation.y = 2.6;
    root.add(cat);
  }

  // ================= Paper star lantern over the rug =================
  const starMat = interior(new THREE.MeshStandardMaterial({ color: 0xffbf80, roughness: 0.9, emissive: new THREE.Color(1, 0.45, 0.16), emissiveIntensity: 0, side: THREE.DoubleSide }));
  const star = new THREE.Group();
  {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.075 : 0.18; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.01, bevelSegments: 1 }).translate(0, 0, -0.025);
    const m = new THREE.Mesh(g, starMat);
    star.add(m);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.5, 4), matte);
    cord.geometry = vc(cord.geometry, 0x5a4a3a);
    cord.position.y = 0.43;
    star.add(cord);
    star.position.set(ZONES.rug.x, HUT.height - 0.62, ZONES.rug.z);
    root.add(star);
    glowSpots.push({ p: star.position.clone(), s: 1.0 });
  }

  // ================= Woven plates on the wall by the door =================
  {
    const plate = (key, cols, r, x, y) => {
      const m = mat({ map: wovenTexture(key, cols, 8), roughness: 0.95 });
      const g = new THREE.CylinderGeometry(r, r * 0.92, 0.025, 36).rotateX(Math.PI / 2);
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, D - 0.02);
      o.castShadow = o.receiveShadow = true;
      root.add(o);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 36), wicker);
      rim.geometry = vc(rim.geometry, 0xffffff);
      rim.position.copy(o.position).add(new THREE.Vector3(0, 0, -0.012));
      root.add(rim);
    };
    plate('plateA', [[226, 190, 140], [240, 140, 110], [226, 190, 140], [250, 236, 214]], 0.2, 0.18, 2.02);
    plate('plateB', [[96, 170, 164], [250, 236, 214], [226, 190, 140]], 0.14, 0.6, 2.22);
    plate('plateC', [[242, 196, 90], [226, 190, 140], [250, 236, 214]], 0.11, 0.55, 1.78);
  }

  // ================= Fairy lights: a jar on the sill and a twinkling strand above the reading nook =================
  {
    const wo = HUT.window;
    const jx = wo.x1 - 0.55, jz = D + 0.05, jy = wo.sill;
    add('gloss', new THREE.CylinderGeometry(0.06, 0.055, 0.17, 18, 1, true), 0xd8eef0, M(jx, jy + 0.085, jz));
    add('matte', new THREE.CylinderGeometry(0.045, 0.045, 0.02, 14), 0xc99a5e, M(jx, jy + 0.18, jz));
    for (let i = 0; i < 14; i++) fairy.push(new THREE.Vector3(jx + (rand() - 0.5) * 0.07, jy + 0.03 + rand() * 0.12, jz + (rand() - 0.5) * 0.07));
    // strand along the west wall over the nook window, in little swags
    const ww = HUT.westWindow;
    const z0 = ww.z0 - 0.5, z1 = ww.z1 + 0.25, y0 = ww.top + 0.22;
    const pts = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(new THREE.Vector3(-W + 0.04, y0 - 0.1 * Math.abs(Math.sin(t * Math.PI * 3)), z0 + (z1 - z0) * t)); }
    add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.003, 4), 0x3a3026);
    for (let i = 0; i < 22; i++) { const p = new THREE.CatmullRomCurve3(pts).getPointAt((i + 0.5) / 22); fairy.push(p.add(new THREE.Vector3(0.01, -0.015, 0))); }
    // a shell garland under the sea window's curtain rod
    const gy = wo.top + 0.03;
    for (let i = 0; i < 9; i++) {
      const x = wo.x0 + 0.15 + ((wo.x1 - wo.x0 - 0.3) * i) / 8;
      const y = gy - 0.08 * Math.sin((i / 8) * Math.PI);
      add('gloss', new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), [0xfbe8da, 0xf4c8b0, 0xffe2ea, 0xf6dcc8][i % 4], M(x, y, D - 0.14, Math.PI / 2 + 0.3, 0, 0, 0.03, 0.018, 0.026));
    }
    add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(wo.x0 + 0.15 + ((wo.x1 - wo.x0 - 0.3) * i) / 8, gy + 0.02 - 0.08 * Math.sin((i / 8) * Math.PI), D - 0.15))), 24, 0.0025, 4), 0xc8a676);
  }

  // ---------- build ----------
  for (const [k, m] of [['matte', matte], ['gloss', gloss], ['wicker', wicker], ['knit', knit]]) {
    if (!B[k].length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(B[k]), m);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 6, 4), bulbMat, fairy.length);
  fairy.forEach((p, i) => bulbs.setMatrixAt(i, M(p.x, p.y, p.z)));
  root.add(bulbs);
  const fairyGlow = createGlow(fairy, { size: 0.09, color: new THREE.Color(1, 0.72, 0.4), flicker: 0.6 });
  const lampGlow = createGlow(glowSpots.map((g) => g.p), { size: glowSpots.map((g) => g.s), color: new THREE.Color(1, 0.62, 0.32) });
  root.add(fairyGlow.points, lampGlow.points);
  const shadeMat = gloss; // (the lamp shade glows through the star material below)

  return {
    update(dt, t, { lampLevel: L, viewPx, fov }) {
      // the cat breathes, and its tail tip twitches now and then
      const br = 1 + 0.035 * Math.sin(t * 1.6);
      cat.scale.set(1, br, 1 + (br - 1) * 0.5);
      star.rotation.y = 0.25 * Math.sin(t * 0.15);
      starMat.emissiveIntensity = 0.05 + 0.4 * L;
      lampShadeMat.emissiveIntensity = 0.7 * L;
      bulbMat.color.setRGB(1, 0.8, 0.55).multiplyScalar(0.6 + 3.2 * L);
      fairyGlow.update(t, 0.45 * L + 0.04, viewPx, fov);
      lampGlow.update(t, 0.3 * L, viewPx, fov);
      void shadeMat; void shared; void dt;
    },
  };
}
