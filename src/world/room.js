// The room inside the hut: bed with patchwork quilt, desk + chair, table lamp (real light), bookshelf,
// braided rug, cork photo board (your photos as polaroids), hanging plants, sheer curtain in the breeze.
// Built in hut-local coordinates (origin = centre of the floor, +z toward the sea window wall).
// Window/door daylight comes from one-sided RectAreaLights at the openings (no light leaks outside).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Kit } from './kit.js';
import { HUT } from './layout.js';
import { getMaterials, INTERIOR_ENV } from './materials.js';
import { quiltTexture, rugTexture, corkTexture, fabricTexture, leafClusterTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { QUALITY } from './quality.js';

const D = HUT.d / 2, W = HUT.w / 2;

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
  const interiorMat = (opts) => new THREE.MeshStandardMaterial({ envMapIntensity: INTERIOR_ENV, ...opts });

  const kit = new Kit();
  kit.uvScale.set('furniture', 0.8);
  kit.uvScale.set('furnitureLight', 0.8);

  // ---------- Bed ----------
  const bx0 = -1.98, bx1 = -1.03, bz0 = -1.74, bz1 = 0.22;
  const bcx = (bx0 + bx1) / 2;
  for (const [lx, lz] of [[bx0 + 0.04, bz0 + 0.04], [bx1 - 0.04, bz0 + 0.04], [bx0 + 0.04, bz1 - 0.04], [bx1 - 0.04, bz1 - 0.04]]) {
    kit.box([lx - 0.035, 0, lz - 0.035], [lx + 0.035, 0.3, lz + 0.035], { all: 'furniture' });
  }
  kit.box([bx0, 0.2, bz0], [bx1, 0.32, bz0 + 0.04], { all: 'furniture' });
  kit.box([bx0, 0.2, bz1 - 0.04], [bx1, 0.32, bz1], { all: 'furniture' });
  kit.box([bx0, 0.2, bz0], [bx0 + 0.04, 0.32, bz1], { all: 'furniture' });
  kit.box([bx1 - 0.04, 0.2, bz0], [bx1, 0.32, bz1], { all: 'furniture' });
  // headboard with slats
  kit.box([bx0, 0.3, bz0], [bx1, 0.36, bz0 + 0.05], { all: 'furniture' });
  kit.box([bx0, 0.92, bz0], [bx1, 0.99, bz0 + 0.05], { all: 'furniture' });
  for (let i = 0; i < 6; i++) {
    const x = bx0 + 0.1 + (i * (bx1 - bx0 - 0.2)) / 5;
    kit.box([x - 0.03, 0.36, bz0 + 0.01], [x + 0.03, 0.92, bz0 + 0.04], { all: 'furniture' });
  }
  for (const x of [bx0 + 0.035, bx1 - 0.035]) kit.box([x - 0.035, 0, bz0], [x + 0.035, 1.02, bz0 + 0.06], { all: 'furniture' });
  kit.box([bx0, 0.3, bz1 - 0.05], [bx1, 0.38, bz1], { all: 'furniture' });
  solid(bx0, bx1, bz0, bz1, 0.55);

  const mattressTop = 0.5;
  const mattress = new THREE.Mesh(new RoundedBoxGeometry(bx1 - bx0 - 0.06, 0.19, bz1 - bz0 - 0.1, 3, 0.05), M.linen);
  mattress.position.set(bcx, mattressTop - 0.095, (bz0 + bz1) / 2 - 0.01);
  root.add(mattress);

  // Quilt: a draped grid over the lower part of the bed.
  const quiltMat = interiorMat({ map: quiltTexture(), roughness: 0.95, side: THREE.DoubleSide });
  {
    const qw = 1.32, ql = 1.5, nx = 44, nz = 48;
    const g = new THREE.PlaneGeometry(qw, ql, nx, nz);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const hw = (bx1 - bx0 - 0.06) / 2 - 0.02, footZ = bz1 - 0.035, r = 0.06;
    const zTop = footZ - (ql - 0.3); // head end of the quilt; 0.3 m hangs over the foot
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getZ(i);
      let z = zTop + (v + ql / 2);
      let x = u, y = mattressTop + 0.012;
      // fold toward the sides
      const s = Math.abs(u) - hw;
      if (s > 0) {
        const sign = Math.sign(u);
        if (s < (r * Math.PI) / 2) { const a = s / r; x = sign * (hw + r * Math.sin(a)); y -= r * (1 - Math.cos(a)); }
        else { x = sign * (hw + r); y -= r + (s - (r * Math.PI) / 2); }
      }
      // fold over the foot end
      const t = z - footZ;
      if (t > 0) {
        if (t < (r * Math.PI) / 2) { const a = t / r; z = footZ + r * Math.sin(a); y -= r * (1 - Math.cos(a)); }
        else { z = footZ + r; y -= r + (t - (r * Math.PI) / 2); }
      }
      y = Math.max(y, 0.24);
      // soft wrinkles
      y += 0.008 * Math.sin(u * 23 + v * 7) * Math.sin(v * 11) * (s < 0 && t < 0 ? 1 : 0.3);
      // a turned-back edge at the head end
      if (v < -ql / 2 + 0.2) y += 0.02 * (1 - (v + ql / 2) / 0.2);
      pos.setXYZ(i, x + bcx, y, z);
    }
    g.computeVertexNormals();
    const quilt = new THREE.Mesh(g, quiltMat);
    quilt.castShadow = true;
    quilt.receiveShadow = true;
    root.add(quilt);
  }
  // pillows
  const pillowGeo = new RoundedBoxGeometry(0.62, 0.13, 0.36, 4, 0.06);
  {
    const pg = pillowGeo.clone();
    const p = pg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const puff = 1 - Math.pow(Math.abs(x) / 0.31, 4) * 0.5 - Math.pow(Math.abs(z) / 0.18, 4) * 0.35;
      p.setY(i, y * Math.max(0.35, puff));
    }
    pg.computeVertexNormals();
    const p1 = new THREE.Mesh(pg, M.linen);
    p1.position.set(bcx, mattressTop + 0.17, bz0 + 0.2);
    p1.rotation.x = -1.1;
    const p2 = new THREE.Mesh(pg, interiorMat({ map: fabricTexture('pillowBlue', [168, 196, 214]), roughness: 0.95 }));
    p2.position.set(bcx + 0.04, mattressTop + 0.07, bz0 + 0.45);
    p2.rotation.set(-0.12, 0.15, 0.03);
    for (const pm of [p1, p2]) { pm.castShadow = pm.receiveShadow = true; root.add(pm); }
  }

  // ---------- Bookshelf ----------
  const sx0 = -0.95, sx1 = -0.08, sz0 = -1.74, sz1 = -1.42, sh = 1.8;
  kit.box([sx0, 0, sz0], [sx0 + 0.03, sh, sz1], { all: 'furnitureLight' });
  kit.box([sx1 - 0.03, 0, sz0], [sx1, sh, sz1], { all: 'furnitureLight' });
  kit.box([sx0, 0, sz0], [sx1, sh, sz0 + 0.015], { all: 'furnitureLight' });
  const shelves = [0.06, 0.48, 0.9, 1.32, sh - 0.03];
  for (const y of shelves) kit.box([sx0 + 0.03, y - 0.03, sz0], [sx1 - 0.03, y, sz1], { all: 'furnitureLight' });
  solid(sx0, sx1, sz0, sz1, sh);
  {
    const rand = mulberry32(77);
    const cols = [0x9c3b32, 0x2f4a6d, 0x4e6b3a, 0xc89b3c, 0xe6dcc4, 0x3d7a78, 0x6b4a33, 0x8a5a7a, 0xd27a4a, 0x1f2f3f];
    const mats = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const im = new THREE.InstancedMesh(geo, interiorMat({ roughness: 0.75 }), 140);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const c = new THREE.Color();
    let n = 0;
    for (let lv = 0; lv < 4; lv++) {
      const y0 = shelves[lv];
      let x = sx0 + 0.04;
      while (x < sx1 - 0.08 && n < 140) {
        if (rand() < 0.08) { x += 0.06 + rand() * 0.08; continue; }
        const bw = 0.022 + rand() * 0.03, bh = 0.2 + rand() * 0.13, bd = 0.17 + rand() * 0.07;
        const lean = x > sx1 - 0.16 && rand() < 0.6 ? 0.25 : 0;
        e.set(0, 0, -lean);
        q.setFromEuler(e);
        s.set(bw, bh, bd);
        p.set(x + bw / 2 + Math.sin(lean) * bh / 2, y0 + (bh / 2) * Math.cos(lean), sz0 + 0.02 + bd / 2);
        m.compose(p, q, s);
        im.setMatrixAt(n, m);
        im.setColorAt(n, c.setHex(cols[Math.floor(rand() * cols.length)]).multiplyScalar(0.75 + rand() * 0.3));
        n++;
        x += bw + 0.002;
        if (lean) break;
      }
    }
    im.count = n;
    im.castShadow = im.receiveShadow = true;
    root.add(im);
    mats.push(im.material);
  }

  // ---------- Desk, chair ----------
  const dx0 = 0.15, dx1 = 1.35, dz0 = -1.74, dz1 = -1.14, dtop = 0.76;
  kit.box([dx0, dtop - 0.035, dz0], [dx1, dtop, dz1], { all: 'furniture' });
  for (const [lx, lz] of [[dx0 + 0.04, dz0 + 0.04], [dx1 - 0.04, dz0 + 0.04], [dx0 + 0.04, dz1 - 0.04], [dx1 - 0.04, dz1 - 0.04]]) {
    kit.box([lx - 0.025, 0, lz - 0.025], [lx + 0.025, dtop - 0.035, lz + 0.025], { all: 'furniture' });
  }
  kit.box([dx0 + 0.02, dtop - 0.13, dz0 + 0.02], [dx1 - 0.02, dtop - 0.035, dz0 + 0.04], { all: 'furniture' });
  kit.box([0.82, dtop - 0.14, dz0 + 0.05], [dx1 - 0.05, dtop - 0.035, dz1 - 0.01], { all: 'furnitureLight' });
  kit.geometry('metal', new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(1.08, dtop - 0.09, dz1 + 0.005));
  solid(dx0, dx1, dz0, dz1, dtop);
  // chair (own transform)
  const chair = new Kit();
  chair.uvScale.set('furniture', 0.8);
  const cs = 0.42, ch = 0.45;
  for (const [lx, lz] of [[-cs / 2 + 0.03, -cs / 2 + 0.03], [cs / 2 - 0.03, -cs / 2 + 0.03], [-cs / 2 + 0.03, cs / 2 - 0.03], [cs / 2 - 0.03, cs / 2 - 0.03]]) {
    chair.box([lx - 0.02, 0, lz - 0.02], [lx + 0.02, ch, lz + 0.02], { all: 'furniture' });
  }
  chair.box([-cs / 2, ch, -cs / 2], [cs / 2, ch + 0.03, cs / 2], { all: 'furniture' });
  for (const lx of [-cs / 2 + 0.03, cs / 2 - 0.03]) chair.box([lx - 0.02, ch, cs / 2 - 0.05], [lx + 0.02, 0.92, cs / 2 - 0.01], { all: 'furniture' });
  for (const y of [0.62, 0.76, 0.88]) chair.box([-cs / 2 + 0.03, y - 0.03, cs / 2 - 0.045], [cs / 2 - 0.03, y + 0.03, cs / 2 - 0.015], { all: 'furniture' });
  const chairMesh = chair.build(M);
  chairMesh.position.set(0.72, 0, -0.98);
  chairMesh.rotation.y = 0.18;
  root.add(chairMesh);
  {
    const [wx, wz] = toWorld(0.72, -0.98);
    collision.addCircle({ x: wx, z: wz, r: 0.24, bottom: F, top: F + 0.92 });
  }

  // desk things: mug, notebook, small plant
  {
    const mugMat = interiorMat({ color: 0xd8e4e8, roughness: 0.35 });
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 20), mugMat);
    mug.position.set(0.98, dtop + 0.048, -1.33);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 8, 16), mugMat);
    handle.position.set(1.025, dtop + 0.05, -1.33);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.036, 20).rotateX(-Math.PI / 2), interiorMat({ color: 0x6a3d1a, roughness: 0.15 }));
    tea.position.set(0.98, dtop + 0.085, -1.33);
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.29), interiorMat({ color: 0x47658a, roughness: 0.7 }));
    book.position.set(0.72, dtop + 0.009, -1.4);
    book.rotation.y = 0.2;
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.27), M.white);
    page.position.set(0.72, dtop + 0.022, -1.4);
    page.rotation.y = 0.18;
    for (const o of [mug, handle, tea, book, page]) { o.castShadow = true; o.receiveShadow = true; root.add(o); }
  }

  // ---------- Table lamp ----------
  const lampX = 0.36, lampZ = -1.5;
  const ceramic = interiorMat({ color: 0xc87b52, roughness: 0.4 });
  const lampBase = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0.08, 0.02), new THREE.Vector2(0.07, 0.08),
    new THREE.Vector2(0.045, 0.16), new THREE.Vector2(0.02, 0.2), new THREE.Vector2(0.012, 0.22), new THREE.Vector2(0, 0.22),
  ], 24), ceramic);
  lampBase.position.set(lampX, dtop, lampZ);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 8), M.metal);
  stem.position.set(lampX, dtop + 0.29, lampZ);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xf3e2c0, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: INTERIOR_ENV,
    emissive: new THREE.Color(1.0, 0.62, 0.3), emissiveIntensity: 0,
  });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.14, 0.17, 32, 1, true), shadeMat);
  shade.position.set(lampX, dtop + 0.39, lampZ);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), bulbMat);
  bulb.position.set(lampX, dtop + 0.37, lampZ);
  for (const o of [lampBase, stem]) { o.castShadow = true; o.receiveShadow = true; }
  root.add(lampBase, stem, shade, bulb);
  const lamp = new THREE.PointLight(0xffb36b, 0, 9, 2);
  lamp.position.set(lampX, dtop + 0.36, lampZ);
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.camera.near = 0.05;
  lamp.shadow.bias = -0.002;
  lamp.shadow.radius = 4;
  lamp.castShadow = QUALITY.lampShadow;
  root.add(lamp);

  // ---------- Photo board ----------
  const pbx = 0.75, pby = 1.55, pbw = 1.12, pbh = 0.76;
  const corkMat = interiorMat({ map: corkTexture(), roughness: 0.95 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(pbw, pbh, 0.018), corkMat);
  board.position.set(pbx, pby, -D + 0.012);
  board.receiveShadow = true;
  root.add(board);
  kit.box([pbx - pbw / 2 - 0.035, pby - pbh / 2 - 0.035, -D], [pbx + pbw / 2 + 0.035, pby - pbh / 2, -D + 0.035], { all: 'furnitureLight' });
  kit.box([pbx - pbw / 2 - 0.035, pby + pbh / 2, -D], [pbx + pbw / 2 + 0.035, pby + pbh / 2 + 0.035, -D + 0.035], { all: 'furnitureLight' });
  kit.box([pbx - pbw / 2 - 0.035, pby - pbh / 2, -D], [pbx - pbw / 2, pby + pbh / 2, -D + 0.035], { all: 'furnitureLight' });
  kit.box([pbx + pbw / 2, pby - pbh / 2, -D], [pbx + pbw / 2 + 0.035, pby + pbh / 2, -D + 0.035], { all: 'furnitureLight' });
  const photoGroup = new THREE.Group();
  photoGroup.position.set(pbx, pby, -D + 0.022);
  root.add(photoGroup);
  const paperMat = interiorMat({ color: 0xf6f3ea, roughness: 0.85 });
  const clipMat = interiorMat({ color: 0xc9a273, roughness: 0.7 });
  const pinMat = interiorMat({ color: 0xd8403a, roughness: 0.35 });
  const paperGeo = new THREE.BoxGeometry(0.16, 0.19, 0.003);
  const photoGeo = new THREE.PlaneGeometry(0.136, 0.136);
  const clipGeo = new THREE.BoxGeometry(0.016, 0.05, 0.014);
  let photoTextures = [];
  const SLOTS = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) SLOTS.push([-0.39 + c * 0.26, 0.17 - r * 0.35]);

  function setPhotos(images) {
    for (const t of photoTextures) t.dispose();
    photoTextures = [];
    photoGroup.clear();
    const list = images.slice(-SLOTS.length);
    const rand = mulberry32(5);
    list.forEach((img, i) => {
      const newest = i === list.length - 1;
      const g = new THREE.Group();
      const [sx, sy] = SLOTS[i];
      g.position.set(sx + (rand() - 0.5) * 0.02, sy + (rand() - 0.5) * 0.02, newest ? 0.006 : 0.002 + i * 0.0003);
      g.rotation.z = (rand() - 0.5) * 0.14;
      if (newest) g.scale.setScalar(1.1);
      const paper = new THREE.Mesh(paperGeo, paperMat);
      paper.castShadow = true;
      paper.receiveShadow = true;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      photoTextures.push(tex);
      const photo = new THREE.Mesh(photoGeo, interiorMat({ map: tex, roughness: 0.45 }));
      photo.position.set(0, 0.016, 0.0017);
      g.add(paper, photo);
      if (newest) {
        const pin = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), pinMat);
        pin.position.set(0, 0.083, 0.012);
        pin.castShadow = true;
        g.add(pin);
      } else {
        const clip = new THREE.Mesh(clipGeo, clipMat);
        clip.position.set(0, 0.09, 0.008);
        clip.castShadow = true;
        g.add(clip);
      }
      photoGroup.add(g);
    });
  }

  // ---------- Rug ----------
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.012, 72), [
    interiorMat({ color: 0x9a6a4a, roughness: 1 }),
    interiorMat({ map: rugTexture(), roughness: 1 }),
    interiorMat({ color: 0x9a6a4a, roughness: 1 }),
  ]);
  rug.position.set(0.12, 0.006, -0.1);
  rug.receiveShadow = true;
  root.add(rug);

  // ---------- Plants ----------
  const leafMat = interiorMat({ map: leafClusterTexture('leaves', [70, 128, 50]), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 });
  const potMat = interiorMat({ color: 0xb56a45, roughness: 0.85 });
  const potGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0.1, 0.11), new THREE.Vector2(0.115, 0.13),
    new THREE.Vector2(0.115, 0.15), new THREE.Vector2(0.1, 0.15), new THREE.Vector2(0.09, 0.13), new THREE.Vector2(0, 0.13),
  ], 20);
  function leafy(count, radius, droop, seed) {
    const g = new THREE.Group();
    const rand = mulberry32(seed);
    const card = new THREE.PlaneGeometry(0.28, 0.28);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(card, leafMat);
      const a = rand() * Math.PI * 2, r = rand() * radius;
      m.position.set(Math.cos(a) * r, 0.12 + rand() * 0.12 - (r / radius) * droop, Math.sin(a) * r);
      m.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 1.6, a, (rand() - 0.5) * 1.0);
      m.scale.setScalar(0.7 + rand() * 0.6);
      m.castShadow = true;
      g.add(m);
    }
    return g;
  }
  function hangingPlant(x, z, hang, seed) {
    const g = new THREE.Group();
    const ceilingY = HUT.height - 0.17;
    g.position.set(x, ceilingY, z);
    const swing = new THREE.Group();
    g.add(swing);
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
    const leaves = leafy(14, 0.2, 0.02, seed);
    leaves.position.y = potY;
    swing.add(leaves);
    // trailing vines
    const rand = mulberry32(seed + 1);
    for (let v = 0; v < 6; v++) {
      const a = rand() * Math.PI * 2;
      const len = 0.35 + rand() * 0.45;
      for (let s = 0; s < 4; s++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), leafMat);
        const t = (s + 1) / 4;
        m.position.set(Math.cos(a) * (0.12 + t * 0.06), potY + 0.1 - t * len, Math.sin(a) * (0.12 + t * 0.06));
        m.rotation.set((rand() - 0.5) * 0.8, a + Math.PI / 2, (rand() - 0.5) * 0.8);
        m.scale.setScalar(1 - t * 0.4);
        swing.add(m);
      }
    }
    root.add(g);
    const [wx, wz] = toWorld(x, z);
    collision.addCircle({ x: wx, z: wz, r: 0.2, bottom: F + ceilingY - hang - 0.6, top: F + HUT.height });
    return swing;
  }
  const swings = [hangingPlant(-1.72, 1.45, 0.62, 31), hangingPlant(1.74, -1.52, 0.5, 47)];
  // floor plant (east wall)
  {
    const g = new THREE.Group();
    g.position.set(1.72, 0, 0.45);
    const pot = new THREE.Mesh(potGeo, potMat);
    pot.scale.set(1.5, 2.2, 1.5);
    pot.castShadow = true;
    g.add(pot);
    const l = leafy(22, 0.32, -0.15, 91);
    l.position.y = 0.3;
    l.scale.set(1.3, 2.2, 1.3);
    g.add(l);
    root.add(g);
    const [wx, wz] = toWorld(1.72, 0.45);
    collision.addCircle({ x: wx, z: wz, r: 0.28, bottom: F, top: F + 1.2 });
  }

  // ---------- Curtain (vertex-animated sheer) ----------
  const wo = HUT.window;
  const rodY = wo.top + 0.12;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, wo.x1 - wo.x0 + 0.4, 8).rotateZ(Math.PI / 2), M.metal);
  rod.position.set((wo.x0 + wo.x1) / 2, rodY, D - 0.08);
  root.add(rod);
  const curtainUniforms = { uTime: shared.uTime, uWind: shared.uWind };
  const curtainMat = new THREE.MeshStandardMaterial({
    map: fabricTexture('curtain', [250, 247, 240], 0.12),
    transparent: true, opacity: 0.62, side: THREE.DoubleSide, roughness: 0.9,
    depthWrite: false, envMapIntensity: 0.6,
  });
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
  const curtainH = rodY - 0.06 - (wo.sill - 0.08);
  for (const [cx, w, ph] of [[wo.x0 + 0.2, 0.52, 0], [wo.x1 - 0.2, 0.52, 2.1]]) {
    const g = new THREE.PlaneGeometry(w, curtainH, 18, 22);
    const p = g.attributes.position;
    const free = new Float32Array(p.count), phase = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      free[i] = (curtainH / 2 - y) / curtainH;
      phase[i] = ph;
      // pleats
      p.setZ(i, 0.025 * Math.sin((x / w) * Math.PI * 7) * (0.6 + 0.4 * free[i]));
    }
    g.setAttribute('aFree', new THREE.BufferAttribute(free, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.computeVertexNormals();
    const c = new THREE.Mesh(g, curtainMat);
    c.position.set(cx, rodY - 0.06 - curtainH / 2, D - 0.09);
    c.renderOrder = 5;
    root.add(c);
  }

  const furniture = kit.build(M);
  root.add(furniture);

  // ---------- Daylight through the openings (one-sided area lights) ----------
  const winLight = new THREE.RectAreaLight(0xffffff, 0, wo.x1 - wo.x0, wo.top - wo.sill);
  winLight.position.set((wo.x0 + wo.x1) / 2, (wo.sill + wo.top) / 2, D - 0.01);
  winLight.lookAt(winLight.position.x, winLight.position.y, -10);
  const sw = HUT.sideWindow;
  const sideLight = new THREE.RectAreaLight(0xffffff, 0, sw.z1 - sw.z0, sw.top - sw.sill);
  sideLight.position.set(W - 0.01, (sw.sill + sw.top) / 2, (sw.z0 + sw.z1) / 2);
  sideLight.lookAt(-10, sideLight.position.y, sideLight.position.z);
  const dr = HUT.door;
  const doorLight = new THREE.RectAreaLight(0xffffff, 0, dr.x1 - dr.x0, dr.top);
  doorLight.position.set((dr.x0 + dr.x1) / 2, dr.top / 2, D - 0.01);
  doorLight.lookAt(doorLight.position.x, doorLight.position.y, -10);
  root.add(winLight, sideLight, doorLight);

  for (const o of furniture.children) { o.castShadow = true; o.receiveShadow = true; }

  let lampLevel = 0;
  return {
    group: root,
    lamp,
    setPhotos,
    photoSlots: SLOTS.length,
    setLampShadow(on) { lamp.castShadow = on; },
    areaLights: [winLight, sideLight, doorLight],
    // daylight: {color: THREE.Color (sky radiance at the openings), level}, lampOn: bool, doorOpen: 0..1
    update(dt, t, { skyColor, skyLevel, lampOn, doorOpen, wind, near = true }) {
      lampLevel += ((lampOn ? 1 : 0) - lampLevel) * Math.min(1, dt * 3);
      lamp.intensity = 2.2 * lampLevel;
      // keep the light in the scene (no shader recompiles); only redraw its shadow map while it's on
      lamp.castShadow = QUALITY.lampShadow;
      lamp.shadow.autoUpdate = lampLevel > 0.01;
      shadeMat.emissiveIntensity = 0.9 * lampLevel;
      bulbMat.color.setRGB(1, 0.85, 0.6).multiplyScalar(0.3 + 3 * lampLevel);
      for (const L of [winLight, sideLight, doorLight]) L.color.copy(skyColor);
      winLight.intensity = skyLevel;
      sideLight.intensity = skyLevel * 0.8;
      doorLight.intensity = skyLevel * doorOpen;
      // area lights are costly for every lit pixel: only on when you're in or near the hut
      winLight.visible = sideLight.visible = doorLight.visible = near;
      swings.forEach((s, i) => {
        s.rotation.z = 0.025 * wind * Math.sin(t * 0.7 + i * 2);
        s.rotation.x = 0.02 * wind * Math.sin(t * 0.53 + i);
        s.rotation.y = 0.15 * Math.sin(t * 0.2 + i * 3);
      });
    },
  };
}
