// Life in the air: seagulls circling over the island on long glides (a flap now and then), one of them
// sometimes coming down to rest on a pier post or the sign, then taking off again; and butterflies
// fluttering round the garden and the flowering bushes by day (they keep a little away from you).
// Both are single instanced meshes with GPU wing motion; positions are a few lines of CPU per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER, DECOR } from './layout.js';
import { mulberry32 } from './noise.js';
import { toonify } from './toon.js';
import { QUALITY } from './quality.js';

function gullGeometry() {
  const parts = [];
  const add = (g, color, wing = 0) => {
    const x = g.index ? g.toNonIndexed() : g;
    if (x.attributes.uv) x.deleteAttribute('uv');
    const n = x.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3), w = new Float32Array(n), sp = new Float32Array(n);
    for (let i = 0; i < n; i++) { col.set([c.r, c.g, c.b], i * 3); w[i] = wing; sp[i] = wing ? Math.min(1, Math.abs(x.attributes.position.getZ(i)) / 0.6) : 0; }
    x.setAttribute('color', new THREE.BufferAttribute(col, 3));
    x.setAttribute('aWing', new THREE.BufferAttribute(w, 1));
    x.setAttribute('aSpan', new THREE.BufferAttribute(sp, 1));
    parts.push(x);
  };
  add(new THREE.SphereGeometry(1, 12, 8).scale(0.2, 0.065, 0.07), 0xf6f6f2);
  add(new THREE.SphereGeometry(0.055, 10, 8).translate(0.19, 0.03, 0), 0xffffff);
  add(new THREE.ConeGeometry(0.018, 0.08, 6).rotateZ(-Math.PI / 2).translate(0.27, 0.025, 0), 0xf2c030);
  add(new THREE.ConeGeometry(0.06, 0.14, 4).scale(1, 0.25, 1).rotateZ(Math.PI / 2).translate(-0.24, 0, 0), 0xe8e8e4);
  for (const s of [1, -1]) {
    // a swept wing: grey top, white trailing edge, black tip
    const w = new THREE.BufferGeometry();
    const P = [], C = [];
    const pts = [[0.07, 0.04], [-0.07, 0.04], [0.05, 0.36], [-0.09, 0.34], [-0.02, 0.62], [-0.11, 0.58]];
    const cols = [0xc8ccd4, 0xf0f0ee, 0xc0c4cc, 0xe8e8e6, 0x303438, 0x303438];
    const tris = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]];
    for (const t of tris) for (const k of t) { P.push(pts[k][0], 0.01, pts[k][1] * s); const c = new THREE.Color(cols[k]); C.push(c.r, c.g, c.b); }
    w.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    w.computeVertexNormals();
    const n = P.length / 3, wing = new Float32Array(n).fill(s), sp = new Float32Array(n);
    for (let i = 0; i < n; i++) sp[i] = Math.abs(P[i * 3 + 2]) / 0.6;
    w.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    w.setAttribute('aWing', new THREE.BufferAttribute(wing, 1));
    w.setAttribute('aSpan', new THREE.BufferAttribute(sp, 1));
    parts.push(w);
  }
  return mergeGeometries(parts);
}

function wingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  // one wing (two lobes) from the body at the left edge; white = wing colour, darker edges and spots
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(52, 44, 50, 36, -0.5, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(40, 92, 34, 26, 0.5, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(40,30,30,.85)'; g.lineWidth = 9;
  g.beginPath(); g.ellipse(52, 44, 50, 36, -0.5, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.ellipse(40, 92, 34, 26, 0.5, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.95)';
  for (const [x, y] of [[80, 24], [92, 40], [64, 104]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(40,30,30,.5)'; g.fillRect(0, 0, 10, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createLife({ shared, heightAt, bushSpots = [] }) {
  const group = new THREE.Group();
  group.name = 'life';
  const rand = mulberry32(2718);

  // ================= Seagulls =================
  const NG = QUALITY.level === 'low' ? 3 : 5;
  const ggeo = gullGeometry();
  const flapA = new THREE.InstancedBufferAttribute(new Float32Array(NG * 2), 2); // flap angle, fold
  ggeo.setAttribute('aFlap', flapA);
  const gmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  gmat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWing, aSpan;\nattribute vec2 aFlap;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float gA = 0.0;
if (aWing != 0.0) {
  gA = (aFlap.x * (0.7 + 0.6 * aSpan) - aFlap.y * 0.9) * aWing;
  float gc = cos(gA), gs = sin(gA);
  objectNormal.yz = vec2(objectNormal.y * gc + objectNormal.z * gs, -objectNormal.y * gs + objectNormal.z * gc);
}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (aWing != 0.0) {
  // folded on the perch: the wing tucks in along the body
  transformed.z *= mix(1.0, 0.28, aFlap.y);
  transformed.x -= aFlap.y * aSpan * 0.12;
  float gc = cos(gA), gs = sin(gA);
  transformed.yz = vec2(transformed.y * gc + transformed.z * gs, -transformed.y * gs + transformed.z * gc);
}`);
  };
  gmat.customProgramCacheKey = () => 'ls-gull';
  toonify(gmat, { rim: 0.8 });
  const gulls = new THREE.InstancedMesh(ggeo, gmat, NG);
  gulls.frustumCulled = false;
  group.add(gulls);
  const perches = [
    new THREE.Vector3(PIER.x - PIER.width / 2 - 0.02, PIER.deckY + 0.88, PIER.z1 - 0.1),
    new THREE.Vector3(PIER.x - PIER.width / 2 - 0.02, PIER.deckY + 0.88, PIER.z0 + 0.3),
    new THREE.Vector3(DECOR.sign.x, heightAt(DECOR.sign.x, DECOR.sign.z) + 1.62, DECOR.sign.z),
  ];
  const G = [];
  for (let i = 0; i < NG; i++) {
    G.push({
      cx: 3 + (rand() - 0.5) * 16, cz: 10 + (rand() - 0.5) * 14, r: 10 + rand() * 14, h: 11 + rand() * 9, w: (0.12 + rand() * 0.08) * (rand() < 0.5 ? -1 : 1), ph: rand() * 6.28,
      state: 'circle', timer: i < 2 ? 12 + i * 18 + rand() * 10 : 1e9, p: new THREE.Vector3(), prev: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), perch: null, flap: 0, fold: 0, burst: rand() * 5,
    });
  }
  const circlePos = (g, t, out) => {
    const a = g.ph + t * g.w;
    return out.set(g.cx + Math.cos(a) * g.r, g.h + Math.sin(t * 0.21 + g.ph) * 1.5, g.cz + Math.sin(a) * g.r);
  };
  const bez = (a, b, f, lift, out) => out.lerpVectors(a, b, f).setY(THREE.MathUtils.lerp(a.y, b.y, f) + Math.sin(Math.PI * f) * lift);
  let busy = new Set();

  // ================= Butterflies =================
  const NB = QUALITY.level === 'low' ? 8 : 16;
  const bgeo = new THREE.BufferGeometry();
  {
    // two wing quads hinged on the body (x axis), uv mirrored for the left wing
    const P = [], U = [], S = [], I = [];
    for (const s of [1, -1]) {
      const b = P.length / 3;
      P.push(-0.05, 0, 0, 0.05, 0, 0, 0.05, 0, 0.1 * s, -0.05, 0, 0.1 * s);
      U.push(0, 0, 0, 1, 1, 1, 1, 0);
      S.push(s, s, s, s);
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    bgeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    bgeo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    bgeo.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 1));
    bgeo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(P.length / 3).fill([0, 1, 0]).flat(), 3));
    bgeo.setIndex(I);
  }
  const bmat = new THREE.MeshStandardMaterial({ map: wingTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 });
  const bU = { uTime: shared.uTime };
  bmat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = bU.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSide;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float bph = instanceMatrix[3].x * 7.1 + instanceMatrix[3].z * 3.3;
float bA = 0.25 + 1.05 * (0.5 + 0.5 * sin(uTime * 15.0 + bph));
transformed.yz = vec2(abs(transformed.z) * sin(bA), transformed.z * cos(bA));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.15;');
  };
  bmat.customProgramCacheKey = () => 'ls-butterfly';
  const flies = new THREE.InstancedMesh(bgeo, bmat, NB);
  flies.frustumCulled = false;
  group.add(flies);
  const BCOL = [0xffd23f, 0xff9a3a, 0x6ab8ff, 0xffffff, 0xff8ac0, 0xb8a0ff, 0x8ae0a0];
  const homes = [new THREE.Vector3(DECOR.garden.x, 0, DECOR.garden.z), ...bushSpots.filter((b) => Math.hypot(b.x, b.z + 2) < 14).slice(0, 6)];
  const B = [];
  for (let i = 0; i < NB; i++) {
    const h = homes[i % homes.length];
    B.push({ hx: h.x, hz: h.z, ph: rand() * 100, sp: 0.3 + rand() * 0.3, r: 0.8 + rand() * 1.6, p: new THREE.Vector3(h.x, 1, h.z), yaw: 0, away: new THREE.Vector2() });
    flies.setColorAt(i, new THREE.Color(BCOL[i % BCOL.length]));
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), sc = new THREE.Vector3();
  return {
    group,
    // player: {x, z, feet}; day: 0..1; rain: 0..1
    update(t, dt, player, day, rain) {
      dt = Math.min(dt, 0.1);
      // --- gulls ---
      const showGulls = day > 0.15;
      gulls.visible = showGulls;
      G.forEach((g, i) => {
        g.prev.copy(g.p);
        if (g.state === 'circle' || g.state === 'perch') g.timer -= dt; // (land/takeoff count up)
        if (g.state === 'circle') {
          circlePos(g, t, g.p);
          g.burst -= dt;
          g.flap = g.burst < 0 ? Math.sin(t * 9 + i) * 0.55 : 0.12 + 0.05 * Math.sin(t * 0.8 + i);
          if (g.burst < -1.6) g.burst = 4 + rand() * 7;
          g.fold = Math.max(0, g.fold - dt * 2);
          if (g.timer < 0 && showGulls && rain < 0.5) {
            const free = perches.filter((p) => !busy.has(p));
            if (free.length) { g.perch = free[Math.floor(rand() * free.length)]; busy.add(g.perch); g.state = 'land'; g.timer = 0; g.from.copy(g.p); g.to.copy(g.perch); }
            else g.timer = 10;
          }
        } else if (g.state === 'land') {
          g.timer += dt;
          const f = Math.min(1, g.timer / 6);
          const ease = f * f * (3 - 2 * f);
          bez(g.from, g.to, ease, 2.5 * (1 - ease), g.p);
          g.flap = f > 0.75 ? Math.sin(t * 11) * 0.7 : 0.25;
          if (f >= 1) { g.state = 'perch'; g.timer = 14 + rand() * 16; }
        } else if (g.state === 'perch') {
          g.p.copy(g.perch);
          g.flap = 0; g.fold = Math.min(1, g.fold + dt * 2.5);
          if (g.timer < 0 || !showGulls) { g.state = 'takeoff'; g.timer = 0; g.from.copy(g.perch); circlePos(g, t + 5, g.to); }
        } else if (g.state === 'takeoff') {
          g.timer += dt;
          const f = Math.min(1, g.timer / 5);
          circlePos(g, t + 5 * (1 - f), g.to);
          bez(g.from, g.to, f * f, 1.5, g.p);
          g.fold = Math.max(0, g.fold - dt * 4);
          g.flap = Math.sin(t * 10) * 0.75;
          if (f >= 1) { g.state = 'circle'; busy.delete(g.perch); g.perch = null; g.timer = 25 + rand() * 30; }
        }
        // orientation from the motion (perched: facing out to sea with a little head-turn)
        v.subVectors(g.p, g.prev);
        let yaw, pitch = 0, roll = 0;
        if (g.state === 'perch') { yaw = -Math.PI / 2 + 0.6 * Math.sin(t * 0.4 + i); }
        else {
          yaw = Math.atan2(-v.z, v.x);
          const sp = Math.hypot(v.x, v.z) / Math.max(dt, 1e-3);
          pitch = Math.atan2(v.y / Math.max(dt, 1e-3), Math.max(sp, 0.5)) * 0.6;
          roll = g.state === 'circle' ? -Math.sign(g.w) * 0.35 : 0;
        }
        e.set(roll, yaw, pitch, 'YZX');
        m4.compose(g.p, q.setFromEuler(e), sc.setScalar(1.5));
        gulls.setMatrixAt(i, m4);
        flapA.setXY(i, g.flap, g.fold);
      });
      gulls.instanceMatrix.needsUpdate = true;
      flapA.needsUpdate = true;
      // --- butterflies (day, not in the rain) ---
      const showB = day > 0.35 && rain < 0.5;
      flies.visible = showB;
      if (showB) B.forEach((b, i) => {
        const a = t * b.sp + b.ph;
        const tx = b.hx + Math.cos(a) * b.r + Math.sin(a * 2.3) * 0.4, tz = b.hz + Math.sin(a * 0.8) * b.r + Math.cos(a * 1.7) * 0.4;
        // shy: drift away from you
        const dx = b.p.x - player.x, dz = b.p.z - player.z, d = Math.hypot(dx, dz);
        if (d < 1.6) b.away.set(dx / d, dz / d).multiplyScalar(1.6 - d);
        b.away.multiplyScalar(Math.exp(-dt * 0.8));
        const ty = heightAt(tx, tz) + 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(a * 3.1)) + Math.abs(Math.sin(t * 6 + b.ph)) * 0.08;
        v.set(tx + b.away.x * 1.5, ty, tz + b.away.y * 1.5);
        const px = b.p.x, pz = b.p.z;
        b.p.lerp(v, Math.min(1, dt * 2.5));
        const mx = b.p.x - px, mz = b.p.z - pz;
        if (Math.abs(mx) + Math.abs(mz) > 1e-4) b.yaw = Math.atan2(-mz, mx);
        e.set(0, b.yaw, 0.2, 'YXZ');
        m4.compose(b.p, q.setFromEuler(e), sc.setScalar(2.1));
        flies.setMatrixAt(i, m4);
      });
      flies.instanceMatrix.needsUpdate = true;
      void one;
    },
  };
}
