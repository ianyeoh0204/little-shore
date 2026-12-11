// Life in the air: seagulls circling over the island on long glides (a flap now and then), one of them
// sometimes coming down to rest on a pier post or the sign, then taking off again; and butterflies
// fluttering round the garden and the flowering bushes by day (they keep a little away from you).
// Both are single instanced meshes with GPU wing motion; positions are a few lines of CPU per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER, DECOR } from './layout.js';
import { mulberry32 } from './noise.js';
import { toonify } from './toon.js';
import { QUALITY, onQualityChange } from './quality.js';

// A stylised herring gull, beak at +x, ~0.5 m long before scaling: white egg body with a grey mantle, round
// head, yellow beak with a red spot, dark eyes, a short white tail, pink legs with webbed feet, and two
// grey wings with a white trailing edge and black tips (two segments each — arm and hand — so they bend
// as they flap, and fold neatly along the back when perched).
// Attributes: color, aWing (±1 for the wings, 0 otherwise), aSpan (0 shoulder … 1 tip), aLeg (1 legs/feet).
function gullGeometry() {
  const parts = [];
  const add = (g, color, { wing = 0, leg = 0 } = {}) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k);
    if (!x.attributes.normal) x.computeVertexNormals();
    const P = x.attributes.position, n = P.count, col = new Float32Array(n * 3), w = new Float32Array(n), sp = new Float32Array(n), lg = new Float32Array(n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      if (typeof color === 'function') color(P.getX(i), P.getY(i), P.getZ(i), c); else c.set(color);
      col.set([c.r, c.g, c.b], i * 3); w[i] = wing; lg[i] = leg;
      sp[i] = wing ? Math.min(1, Math.abs(P.getZ(i)) / 0.62) : 0;
    }
    x.setAttribute('color', new THREE.BufferAttribute(col, 3));
    x.setAttribute('aWing', new THREE.BufferAttribute(w, 1));
    x.setAttribute('aSpan', new THREE.BufferAttribute(sp, 1));
    x.setAttribute('aLeg', new THREE.BufferAttribute(lg, 1));
    parts.push(x);
  };
  const WHITE = new THREE.Color(0xf7f7f3), GREY = new THREE.Color(0x8e9aac);
  // body: a long egg, breast fuller than the tail end, grey across the back
  const body = new THREE.SphereGeometry(1, 18, 12);
  { const p = body.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); const t = X < 0 ? 1 - 0.45 * X * X : 1 - 0.12 * X * X; p.setXYZ(i, X * 0.2, Y * 0.072 * t + 0.012 * (1 - X * X), Z * 0.07 * t); } body.computeVertexNormals(); }
  add(body, (x, y, z, c) => c.copy(WHITE).lerp(GREY, THREE.MathUtils.smoothstep(y, 0.035, 0.07) * THREE.MathUtils.smoothstep(x, 0.13, -0.05) * 0.9));
  add(new THREE.SphereGeometry(0.062, 12, 9).translate(0.14, 0.035, 0), WHITE); // neck
  add(new THREE.SphereGeometry(0.05, 14, 10).scale(1.12, 1, 0.92).translate(0.2, 0.075, 0), WHITE); // head
  for (const s of [1, -1]) add(new THREE.SphereGeometry(0.0085, 6, 5).translate(0.228, 0.088, s * 0.039), 0x1a1a1e);
  add(new THREE.ConeGeometry(0.015, 0.08, 8).rotateZ(-Math.PI / 2).scale(1, 1.15, 0.8).translate(0.282, 0.066, 0), 0xf4c232); // beak
  add(new THREE.SphereGeometry(0.0065, 6, 4).translate(0.296, 0.056, 0), 0xe0402a); // red spot
  add(new THREE.ConeGeometry(0.06, 0.15, 8).rotateZ(Math.PI / 2).scale(1, 0.32, 1).translate(-0.255, 0.02, 0), (x, y, z, c) => c.copy(WHITE)); // tail
  // legs and webbed feet (tucked away in flight)
  for (const s of [1, -1]) {
    add(new THREE.CylinderGeometry(0.0075, 0.0065, 0.1, 5).translate(0.01, -0.105, s * 0.028), 0xeea08a, { leg: 1 });
    const foot = new THREE.BufferGeometry();
    foot.setAttribute('position', new THREE.Float32BufferAttribute([0.0, -0.155, s * 0.028, 0.06, -0.156, s * 0.05, 0.065, -0.156, s * 0.006, 0.0, -0.155, s * 0.028, 0.065, -0.156, s * 0.006, 0.06, -0.156, s * 0.05], 3));
    foot.computeVertexNormals();
    add(foot, 0xeea08a, { leg: 1 });
  }
  // wings: a grid along the span (arm 0.04–0.33, hand 0.33–0.62), chord along x
  for (const s of [1, -1]) {
    const NS = 8, P = [], idx = [];
    for (let i = 0; i <= NS; i++) {
      const sp = 0.04 + (0.58 * i) / NS;
      const lead = 0.075 - 0.02 * (sp / 0.62) - (sp > 0.33 ? (sp - 0.33) * 0.38 : 0);
      const trail = -0.095 + (sp > 0.42 ? (sp - 0.42) * 0.42 : 0);
      for (let j = 0; j <= 2; j++) P.push(lead + (trail - lead) * (j / 2), 0.035, s * sp);
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, (x, y, z, c) => {
      const sp = Math.abs(z);
      c.copy(GREY);
      if (x < -0.07 && sp < 0.5) c.copy(WHITE); // white trailing edge
      if (sp > 0.47) c.setHex(0x222428);         // black tips …
      if (sp > 0.56 && sp < 0.6 && x < 0.0) c.copy(WHITE); // … with a white mirror spot
    }, { wing: s });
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
  const NG = 5; // (Low flies 3: instance count set at runtime)
  const ggeo = gullGeometry();
  const flapA = new THREE.InstancedBufferAttribute(new Float32Array(NG * 4), 4); // flap amplitude, fold (perched), flap phase, glide
  ggeo.setAttribute('aFlap', flapA);
  const gmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  gmat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aWing, aSpan, aLeg;
attribute vec4 aFlap;
// the wing bends at the wrist: the arm turns by a1 round the shoulder, the hand by a2 round the wrist
vec3 lsWing(vec3 p, float a1, float a2) {
  float side = sign(p.z), zs = abs(p.z), W = 0.33;
  vec2 yz;
  if (zs <= W) yz = vec2(p.y * cos(a1) + zs * sin(a1), zs * cos(a1) - p.y * sin(a1));
  else {
    vec2 wr = vec2(W * sin(a1), W * cos(a1));
    float r = zs - W;
    yz = wr + vec2((p.y - 0.035) * cos(a2) + r * sin(a2), r * cos(a2) - (p.y - 0.035) * sin(a2)) + vec2(0.035 * cos(a1), -0.035 * sin(a1));
  }
  return vec3(p.x, yz.x, side * yz.y);
}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float gA1 = aFlap.x * sin(aFlap.z) + aFlap.w * 0.1;
float gA2 = gA1 + aFlap.x * 0.65 * sin(aFlap.z - 0.9) - aFlap.w * 0.16;
if (aWing != 0.0) {
  float ga = mix(gA1, gA2, step(0.33, abs(position.z)));
  float gc = cos(ga), gs = sin(ga), sd = sign(position.z);
  float nzs = objectNormal.z * sd;
  vec3 n = vec3(objectNormal.x, objectNormal.y * gc + nzs * gs, sd * (nzs * gc - objectNormal.y * gs));
  objectNormal = normalize(mix(n, vec3(0.0, 0.35, sign(position.z)), aFlap.y));
}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (aWing != 0.0) {
  vec3 flying = lsWing(position, gA1, gA2);
  // folded on the perch: the wing lies along the back, tips crossing over the tail
  float zs = abs(position.z);
  vec3 folded = vec3(0.07 - zs * 0.6 + position.x * 0.22, 0.05 + (position.x + 0.01) * 0.34 - zs * 0.035, sign(position.z) * (0.084 - zs * 0.05));
  transformed = mix(flying, folded, aFlap.y);
}
if (aLeg > 0.5) {
  // in flight the legs tuck up under the belly
  transformed = mix(vec3(position.x * 0.6 - 0.06, -0.05, position.z * 0.6), transformed, aFlap.y);
}`);
  };
  gmat.customProgramCacheKey = () => 'ls-gull';
  toonify(gmat, { rim: 0.8 });
  const GULL_SCALE = 1.4, PERCH_LIFT = 0.157 * GULL_SCALE; // (feet at y = -0.157 in the model)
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
      state: 'circle', timer: i < 2 ? 12 + i * 18 + rand() * 10 : 1e9, p: new THREE.Vector3(), prev: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), perch: null, flap: 0, fold: 0, burst: rand() * 5, phase: rand() * 6.28, glide: 1, rate: 8.5 + rand() * 1.5,
    });
  }
  const circlePos = (g, t, out) => {
    const a = g.ph + t * g.w;
    return out.set(g.cx + Math.cos(a) * g.r, g.h + Math.sin(t * 0.21 + g.ph) * 1.5, g.cz + Math.sin(a) * g.r);
  };
  const bez = (a, b, f, lift, out) => out.lerpVectors(a, b, f).setY(THREE.MathUtils.lerp(a.y, b.y, f) + Math.sin(Math.PI * f) * lift);
  let busy = new Set();

  // ================= Butterflies =================
  const NB = 16; // (Low: 8)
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

  const applyQuality = () => {
    const low = QUALITY.level === 'low';
    gulls.count = low ? 3 : NG;
    flies.count = low ? 8 : NB;
  };
  applyQuality();
  onQualityChange(applyQuality);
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
        if (i >= gulls.count) { // (not flying on Low: free its perch)
          if (g.perch) { busy.delete(g.perch); g.perch = null; g.state = 'circle'; g.timer = 25; g.fold = 0; }
          return;
        }
        g.prev.copy(g.p);
        if (g.state === 'circle' || g.state === 'perch') g.timer -= dt; // (land/takeoff count up)
        if (g.state === 'circle') {
          circlePos(g, t, g.p);
          g.burst -= dt;
          // long glides (wings held in a soft M), a few strong flaps now and then
          const want = g.burst < 0 ? 0.62 : 0.0;
          g.flap += (want - g.flap) * Math.min(1, dt * 3);
          g.glide += ((g.burst < 0 ? 0.3 : 1) - g.glide) * Math.min(1, dt * 2);
          if (g.burst < -1.8) g.burst = 4 + rand() * 7;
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
          g.flap += ((f > 0.7 ? 0.8 : 0.2) - g.flap) * Math.min(1, dt * 3); // backpedalling flaps to land
          g.glide = 1 - f;
          if (f >= 1) { g.state = 'perch'; g.timer = 14 + rand() * 16; }
        } else if (g.state === 'perch') {
          g.p.copy(g.perch);
          g.flap = Math.max(0, g.flap - dt * 2); g.glide = 0; g.fold = Math.min(1, g.fold + dt * 2.2);
          if (g.timer < 0 || !showGulls) { g.state = 'takeoff'; g.timer = 0; g.from.copy(g.perch); circlePos(g, t + 5, g.to); }
        } else if (g.state === 'takeoff') {
          g.timer += dt;
          const f = Math.min(1, g.timer / 5);
          circlePos(g, t + 5 * (1 - f), g.to);
          bez(g.from, g.to, f * f, 1.5, g.p);
          g.fold = Math.max(0, g.fold - dt * 4);
          g.flap += (0.8 - g.flap) * Math.min(1, dt * 4);
          g.glide = Math.min(1, f * 1.5);
          if (f >= 1) { g.state = 'circle'; busy.delete(g.perch); g.perch = null; g.timer = 25 + rand() * 30; }
        }
        // orientation from the motion (perched: facing out to sea with a little head-turn)
        v.subVectors(g.p, g.prev);
        let yaw, pitch = 0, roll = 0;
        if (g.state === 'perch') { yaw = -Math.PI / 2 + 0.6 * Math.sin(t * 0.4 + i); pitch = 0.12; }
        else {
          yaw = Math.atan2(-v.z, v.x);
          const sp = Math.hypot(v.x, v.z) / Math.max(dt, 1e-3);
          pitch = Math.atan2(v.y / Math.max(dt, 1e-3), Math.max(sp, 0.5)) * 0.6;
          roll = g.state === 'circle' ? -Math.sign(g.w) * 0.35 : 0;
        }
        e.set(roll, yaw, pitch, 'YZX');
        g.phase += dt * g.rate;
        // standing on its feet when perched (the perch point is the top of the post / sign)
        v.copy(g.p).y += PERCH_LIFT * g.fold;
        m4.compose(v, q.setFromEuler(e), sc.setScalar(GULL_SCALE));
        gulls.setMatrixAt(i, m4);
        flapA.setXYZW(i, g.flap, g.fold, g.phase, g.glide);
      });
      gulls.instanceMatrix.needsUpdate = true;
      flapA.needsUpdate = true;
      // --- butterflies (day, not in the rain) ---
      const showB = day > 0.35 && rain < 0.5;
      flies.visible = showB;
      if (showB) B.forEach((b, i) => {
        if (i >= flies.count) return;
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
