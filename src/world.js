// The island, hut, palm, dock and the photo line — all built from code-made shapes for Phase 0.
import * as THREE from 'three';
import { part, toon } from './toon.js';

const C = {
  sand: '#f2d6a2',
  rock: '#8a8478',
  rockDark: '#5f5a52',
  grass: '#7cc36a',
  grassDark: '#5aa356',
  wood: '#a8693f',
  woodDark: '#7a4a2c',
  wall: '#fff1dc',
  roof: '#e0674f',
  window: '#3a4a6a',
  trunk: '#b07a4a',
  leaf: '#4fae5a',
  leafDark: '#3d8f4a',
  coconut: '#6b4a2a',
  flower: '#ff8fb1',
  flower2: '#ffd166',
  pot: '#d9774f',
  lantern: '#ffd27a',
  towel: '#7fc8f8',
  starfish: '#ff9a5a',
  paper: '#fffdf6',
  cloud: '#ffffff',
  cloudGrey: '#aeb4c2',
};

// Same wobble formula as the water shader uses for the shoreline foam.
function wobble(geo, a1 = 0.06, a2 = 0.04, phase = 1.0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (Math.hypot(x, z) < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = 1 + a1 * Math.sin(3 * a) + a2 * Math.sin(7 * a + phase);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  return geo;
}

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(scene, { photoTint }) {
  const rand = rng(7);
  const root = new THREE.Group();
  scene.add(root);

  // --- Island ---
  const sand = part(wobble(new THREE.CylinderGeometry(5.4, 4.6, 1.0, 22, 1)), C.sand);
  sand.position.y = -0.3; // top at 0.2, water at 0
  root.add(sand);

  const base = part(wobble(new THREE.CylinderGeometry(4.6, 2.2, 2.2, 12, 1)), C.rockDark, { outline: false });
  base.position.y = -1.9;
  root.add(base);

  const grass = part(wobble(new THREE.CylinderGeometry(3.4, 3.6, 0.3, 16, 1), 0.07, 0.05, 2.0), C.grass);
  grass.position.set(-0.4, 0.32, -0.7);
  root.add(grass);

  // Shore rocks
  for (const [x, y, z, s] of [[4.9, 0.05, -1.6, 0.5], [-4.7, 0.0, 1.7, 0.55], [-3.9, 0.05, -3.4, 0.65], [1.1, 0.0, -5.1, 0.5], [5.3, -0.1, 0.7, 0.35], [-1.8, 0.0, 4.9, 0.35]]) {
    const r = part(new THREE.DodecahedronGeometry(s, 0), rand() > 0.5 ? C.rock : C.rockDark);
    r.position.set(x, y, z);
    r.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    r.scale.y = 0.7;
    root.add(r);
  }

  // Starfish and shells on the sand
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.07 : 0.17;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.04, bevelEnabled: false });
  starGeo.rotateX(-Math.PI / 2);
  const star = part(starGeo, C.starfish);
  star.position.set(1.6, 0.2, 3.9);
  star.rotation.y = 0.4;
  root.add(star);

  // --- Hut ---
  const hut = new THREE.Group();
  hut.position.set(-0.6, 0.47, -0.8);
  hut.rotation.y = 0.35;
  root.add(hut);

  const add = (obj, x, y, z) => { obj.position.set(x, y, z); hut.add(obj); return obj; };
  add(part(new THREE.BoxGeometry(3.0, 0.3, 2.6), C.woodDark), 0, 0.15, 0);
  add(part(new THREE.BoxGeometry(2.6, 1.7, 2.2), C.wall), 0, 1.15, 0);

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-1.65, 0); roofShape.lineTo(1.65, 0); roofShape.lineTo(0, 1.15); roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 2.7, bevelEnabled: false });
  roofGeo.translate(0, 0, -1.35);
  add(part(roofGeo, C.roof), 0, 2.0, 0);
  add(part(new THREE.BoxGeometry(0.3, 0.8, 0.3), C.rock), 0.75, 2.55, -0.55);

  add(part(new THREE.BoxGeometry(0.62, 1.1, 0.06), C.wood), -0.6, 0.85, 1.11);
  add(part(new THREE.BoxGeometry(0.6, 0.45, 0.05), C.window, { glowAmt: 1 }), 0.6, 1.4, 1.11);
  add(part(new THREE.BoxGeometry(0.05, 0.45, 0.6), C.window, { glowAmt: 1 }), 1.31, 1.25, 0.1);
  add(part(new THREE.BoxGeometry(0.13, 0.2, 0.13), C.lantern, { glowAmt: 1.2 }), -1.08, 1.35, 1.17);

  // Porch, posts and the photo line
  add(part(new THREE.BoxGeometry(3.0, 0.15, 0.9), C.wood), 0, 0.22, 1.55);
  for (const x of [-1.35, 1.35]) add(part(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), C.woodDark), x, 1.0, 1.95);

  const lineCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-1.35, 1.62, 1.95),
    new THREE.Vector3(0, 1.28, 1.95),
    new THREE.Vector3(1.35, 1.62, 1.95),
  );
  hut.add(new THREE.Mesh(new THREE.TubeGeometry(lineCurve, 24, 0.012, 5), toon('#1d1b2b')));

  // Plants by the porch
  const pot = add(part(new THREE.CylinderGeometry(0.15, 0.11, 0.26, 8), C.pot), 1.25, 0.43, 1.35);
  const bush = part(new THREE.IcosahedronGeometry(0.22, 0), C.leaf);
  bush.position.y = 0.25;
  pot.add(bush);
  const pot2 = add(part(new THREE.CylinderGeometry(0.12, 0.09, 0.2, 8), C.pot), -1.25, 0.4, 1.3);
  const bush2 = part(new THREE.IcosahedronGeometry(0.17, 0), C.leafDark);
  bush2.position.y = 0.2;
  pot2.add(bush2);

  // --- Photo slots on the line ---
  const slots = [];
  const slotTs = [0.16, 0.33, 0.5, 0.67, 0.84];
  for (let i = 0; i < slotTs.length; i++) {
    const pt = lineCurve.getPoint(slotTs[i]);
    const pivot = new THREE.Group();
    pivot.position.copy(pt);
    hut.add(pivot);

    const frame = part(new THREE.BoxGeometry(0.34, 0.4, 0.015), C.paper);
    frame.position.y = -0.24;
    const photoMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    photoMat.color = photoTint; // shared: dims photos at night
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), photoMat);
    photo.position.set(0, 0.03, 0.009);
    frame.add(photo);
    const clip = part(new THREE.BoxGeometry(0.05, 0.1, 0.035), C.wood, { outline: false });
    clip.position.y = 0.2;
    frame.add(clip);
    pivot.add(frame);
    pivot.visible = false;
    slots.push({ pivot, photo, phase: i * 1.7, pop: 1, texture: null });
  }

  // --- Palm tree ---
  const palm = new THREE.Group();
  palm.position.set(2.4, 0.2, -1.5);
  root.add(palm);
  let px = 0, py = 0;
  for (let i = 0; i < 7; i++) {
    const seg = part(new THREE.CylinderGeometry(0.15 - i * 0.012, 0.17 - i * 0.012, 0.5, 7), C.trunk);
    px = i * i * 0.02;
    seg.position.set(px, py + 0.25, 0);
    seg.rotation.z = -i * 0.05;
    palm.add(seg);
    py += 0.47;
  }
  const leafGeo = new THREE.ConeGeometry(0.26, 1.7, 4, 1);
  leafGeo.rotateZ(-Math.PI / 2);
  leafGeo.scale(1, 0.3, 1);
  leafGeo.translate(0.85, 0, 0);
  const crown = new THREE.Group();
  crown.position.set(px, py, 0);
  palm.add(crown);
  const leaves = [];
  for (let k = 0; k < 7; k++) {
    const yaw = new THREE.Group();
    yaw.rotation.y = (k / 7) * Math.PI * 2 + 0.3;
    const droop = new THREE.Group();
    droop.rotation.z = -0.35 - (k % 3) * 0.12;
    droop.add(part(leafGeo, k % 2 ? C.leaf : C.leafDark));
    yaw.add(droop);
    crown.add(yaw);
    leaves.push(droop);
  }
  for (const [x, z] of [[0.12, 0.08], [-0.1, 0.1], [0.02, -0.13]]) {
    const nut = part(new THREE.IcosahedronGeometry(0.1, 0), C.coconut);
    nut.position.set(x, -0.12, z);
    crown.add(nut);
  }

  // --- Dock ---
  const dock = new THREE.Group();
  dock.position.set(3.9, 0, 2.7);
  dock.rotation.y = -0.6;
  root.add(dock);
  for (let i = 0; i < 9; i++) {
    const plank = part(new THREE.BoxGeometry(0.27, 0.07, 0.95), i % 2 ? C.wood : C.woodDark);
    plank.position.set(i * 0.3, 0.32, 0);
    dock.add(plank);
  }
  for (let i = 0; i < 4; i++) {
    for (const z of [-0.45, 0.45]) {
      const post = part(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), C.woodDark);
      post.position.set(i * 0.8, -0.2, z);
      dock.add(post);
    }
  }

  // --- Beach umbrella and towel ---
  const pole = part(new THREE.CylinderGeometry(0.035, 0.035, 1.4, 6), C.woodDark);
  pole.position.set(2.0, 0.85, 3.0);
  root.add(pole);
  const canopy = part(new THREE.ConeGeometry(0.9, 0.38, 8), C.roof);
  canopy.position.set(2.0, 1.5, 3.0);
  root.add(canopy);
  const towel = part(new THREE.BoxGeometry(0.6, 0.02, 1.0), C.towel);
  towel.position.set(2.45, 0.21, 3.35);
  towel.rotation.y = 0.3;
  root.add(towel);

  // Flowers on the grass
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2, r = 1.8 + rand() * 1.4;
    const f = part(new THREE.IcosahedronGeometry(0.06, 0), rand() > 0.5 ? C.flower : C.flower2, { outline: false });
    f.position.set(-0.4 + Math.cos(a) * r, 0.5, -0.7 + Math.sin(a) * r);
    root.add(f);
  }

  // --- Clouds ---
  const cloudWhite = toon(C.cloud), cloudGrey = toon(C.cloudGrey);
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const n = 3 + (i % 3);
    for (let j = 0; j < n; j++) {
      const puff = part(new THREE.IcosahedronGeometry(0.7 + rand() * 0.5, 1), C.cloud);
      puff.position.set(j * 0.85 - n * 0.42, rand() * 0.35, rand() * 0.5);
      g.add(puff);
    }
    const angle = rand() * Math.PI * 2, radius = 14 + rand() * 8;
    g.userData = { angle, radius, speed: 0.008 + rand() * 0.01, height: 8.5 + rand() * 3 };
    root.add(g);
    clouds.push(g);
  }
  const cloudPuffs = clouds.flatMap((g) => g.children);

  let nextSlot = 0;

  return {
    addPhoto(canvas, { instant = false } = {}) {
      const slot = slots[nextSlot % slots.length];
      nextSlot++;
      slot.texture?.dispose();
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 2;
      slot.texture = tex;
      slot.photo.material.map = tex;
      slot.photo.material.needsUpdate = true;
      slot.pivot.visible = true;
      slot.pop = instant ? 1 : 0;
    },

    setWeather(type) {
      const visible = type === 'clear' ? 3 : 7;
      clouds.forEach((g, i) => (g.visible = i < visible));
      const mat = type === 'rain' || type === 'snow' ? cloudGrey : cloudWhite;
      cloudPuffs.forEach((m) => (m.material = mat));
    },

    update(dt, t, windy) {
      const wind = windy ? 2.2 : 1;
      for (const s of slots) {
        if (s.pop < 1) s.pop = Math.min(1, s.pop + dt * 1.6);
        const e = 1 - Math.pow(1 - s.pop, 3);
        s.pivot.scale.setScalar(Math.max(0.001, e));
        s.pivot.rotation.z = Math.sin(t * 1.3 + s.phase) * 0.05 * wind + (1 - e) * 0.6;
        s.pivot.rotation.x = Math.sin(t * 0.9 + s.phase) * 0.04 * wind;
      }
      leaves.forEach((l, i) => (l.rotation.x = Math.sin(t * 1.1 + i) * 0.05 * wind));
      for (const g of clouds) {
        const u = g.userData;
        u.angle += u.speed * dt;
        g.position.set(Math.cos(u.angle) * u.radius, u.height, Math.sin(u.angle) * u.radius);
        g.lookAt(0, u.height, 0);
      }
    },
  };
}
