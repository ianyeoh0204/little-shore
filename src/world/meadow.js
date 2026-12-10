// A lush, soft meadow: tens of thousands of instanced grass blades (dark base → light tips) swaying in
// rolling gusts on the GPU, tufts of dune grass on the upper beach, and small flowers among the grass —
// a few of them glow softly at night. Blades live in spatial chunks (frustum culling) and fade out with
// distance; how many are drawn follows QUALITY.grassDensity. Grass doesn't cast shadows (cheap).
import * as THREE from 'three';
import { HUT, PIER, DECOR_CLEAR } from './layout.js';
import { mulberry32, smoothstep } from './noise.js';
import { QUALITY, onQualityChange } from './quality.js';

const CHUNK = 7;
const PLAYER_U = { value: new THREE.Vector3(999, 0, 999) }; // the walker's feet (meadow.update)

// One blade: a tapered, slightly curved strip, base at the origin, 1 m tall (instances scale it).
function bladeGeometry(segs = 4) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = 0.5 * (1 - t * 0.92);
    const bend = 0.12 * t * t;
    pos.push(-w, t, bend, w, t, bend);
    uv.push(0, t, 1, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 0.6, 0.8]).flat(), 3));
  g.setIndex(idx);
  return g;
}

// A little five-petal flower on a short stem. aPart: 0 stem, 1 petal, 2 centre.
function flowerGeometry() {
  const parts = [];
  const stem = new THREE.CylinderGeometry(0.006, 0.008, 1, 4, 1).translate(0, 0.5, 0);
  parts.push([stem, 0]);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const petal = new THREE.CircleGeometry(1, 8).scale(0.034, 0.02, 1).rotateX(-Math.PI / 2 + 0.35).translate(0.03, 0, 0).rotateY(a).translate(0, 1.0, 0);
    parts.push([petal, 1]);
  }
  parts.push([new THREE.SphereGeometry(0.016, 6, 4).translate(0, 1.005, 0), 2]);
  const pos = [], nor = [], uv = [], part = [];
  for (const [g0, k] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      uv.push(0, P.getY(i));
      part.push(k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

// Shared GPU wind for instanced plants (world-space, rolling gusts across the island).
const WIND_VERTEX = /* glsl */ `
{
  vec4 base4 = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 wpos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  float bladeH = length(instanceMatrix[1].xyz);
  float k = uv.y * uv.y;
  float ph = dot(base4.xz, vec2(0.21, 0.13));
  float roll = sin(uTime * 0.55 - dot(base4.xz, uWindDir) * 0.32);
  float gust = 0.5 + 0.5 * roll;
  float sway = (0.35 + 0.65 * gust) * (0.75 + 0.25 * sin(uTime * 2.3 + ph * 5.0)) * uWind;
  wpos.xz += uWindDir * k * sway * 0.22 * bladeH;
  wpos.xz += vec2(-uWindDir.y, uWindDir.x) * k * 0.04 * bladeH * sin(uTime * 1.7 + ph * 7.0) * uWind;
  wpos.y -= k * sway * sway * 0.05 * bladeH;
  // grass and flowers lean away from your feet as you walk through
  vec2 lsAway = base4.xz - uPlayer.xz; float lsD = length(lsAway) + 1e-4;
  float lsPush = (1.0 - smoothstep(0.15, 0.85, lsD)) * k * 0.45 * bladeH;
  wpos.xz += lsAway / lsD * lsPush;
  wpos.y -= lsPush * 0.45;
  vNear = 1.0 - smoothstep(0.8, 3.5, lsD);
  // fade out with distance (shrink toward the ground)
  float d = distance(wpos.xz, cameraPosition.xz);
  float fade = 1.0 - smoothstep(uFar * 0.7, uFar, d);
  wpos.y = mix(base4.y - 0.02, wpos.y, fade);
  vGrassH = uv.y;
  vGust = gust;
  mvPosition = viewMatrix * wpos;
  gl_Position = projectionMatrix * mvPosition;
}`;

function patchWind(shader, shared, uniforms, extraVertexHead = '') {
  Object.assign(shader.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uWindDir: shared.uWindDir, uPlayer: PLAYER_U }, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
uniform float uTime, uWind, uFar;
uniform vec2 uWindDir;
uniform vec3 uPlayer;
varying float vGrassH;
varying float vGust;
varying float vNear;
${extraVertexHead}`)
    .replace('#include <project_vertex>', `vec4 mvPosition;\n${WIND_VERTEX}`);
}

export function createMeadow(shared, heightAt, { avoidRocks = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'meadow';
  const rand = mulberry32(909);
  const farU = { uFar: { value: 46 } };

  // ---------- where grass grows ----------
  const hx0 = HUT.x - HUT.w / 2 - 0.5, hx1 = HUT.x + HUT.w / 2 + 0.5;
  const hz0 = HUT.z - HUT.d / 2 - 0.5, hz1 = HUT.z + HUT.d / 2 + HUT.porchDepth + 0.9;
  const stepX = HUT.x + (HUT.door.x0 + HUT.door.x1) / 2, stepZ = hz1;
  const segDist = (px, pz, ax, az, bx, bz) => {
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
    return Math.hypot(px - ax - vx * t, pz - az - vz * t);
  };
  function blocked(x, z) {
    if (x > hx0 && x < hx1 && z > hz0 && z < hz1) return true;                   // hut, porch, steps
    if (segDist(x, z, stepX, stepZ, PIER.x - 0.3, PIER.z0 - 0.6) < 0.75) return true; // sandy path to the pier
    for (const r of avoidRocks) if (Math.hypot(x - r.x, z - r.z) < r.r) return true;
    for (const [cx, cz, r] of DECOR_CLEAR) if (Math.hypot(x - cx, z - cz) < r) return true;
    return false;
  }
  // density 0..1: lush on the green rise and around the hut's sides/back, tufts on the upper beach
  // the open beach in front of the hut (toward the pier and the sea) stays sandy
  const frontZ = HUT.z + HUT.d / 2 + HUT.porchDepth + 0.6;
  function frontBeach(x, z) {
    return smoothstep(frontZ - 1.5, frontZ + 1.5, z) * (1 - smoothstep(8, 11, Math.abs(x - 1.5)));
  }
  function density(x, z, h) {
    if (h < 0.55) return 0;
    const inland = smoothstep(1.0, 1.32, h) * (1 - frontBeach(x, z));
    const dune = smoothstep(0.75, 1.05, h) * (1 - inland) * 0.035;
    return Math.max(inland, dune);
  }

  // ---------- blades ----------
  const bladeGeo = bladeGeometry();
  const bladeMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
  const tint = {
    uBase: { value: new THREE.Color(0.06, 0.16, 0.06) },
    uTip: { value: new THREE.Color(0.42, 0.62, 0.2) },
  };
  bladeMat.onBeforeCompile = (sh) => {
    patchWind(sh, shared, { ...farU, ...tint });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uBase, uTip;\nvarying float vGrassH;\nvarying float vGust;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 gcol = mix(uBase, uTip, smoothstep(0.0, 1.0, vGrassH));
  #ifdef USE_INSTANCING_COLOR
  gcol *= vColor;
  #endif
  diffuseColor.rgb = gcol * (1.0 + 0.12 * vGust * vGrassH);`)
      // soft, wrap-around light on thin blades (no black backsides)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.65));');
  };
  bladeMat.customProgramCacheKey = () => 'ls-grass';

  const chunks = new Map();
  const add = (x, z, y, h, w, col) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push([x, y, z, h, w, rand() * Math.PI * 2, (rand() - 0.5) * 0.5, col]);
  };
  const greens = [[0.9, 1.0, 0.85], [1.0, 1.05, 0.8], [0.85, 0.95, 0.9], [1.1, 1.05, 0.75], [0.95, 1.0, 1.0]];
  let tries = 0, placed = 0, tufts = 0;
  const TARGET = 60000, TUFTS = 110;
  while (placed < TARGET && tries < 900000) {
    tries++;
    const x = -22 + rand() * 48, z = -22 + rand() * 40;
    const y = heightAt(x, z);
    const d = density(x, z, y);
    if (d <= 0 || rand() > d || blocked(x, z)) continue;
    // patchy: a low-frequency mask makes meadows and clearings
    const patch = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.sin(z * 0.23) * 2.0) * Math.sin(z * 0.31 + x * 0.11);
    if (rand() > 0.45 + 0.55 * patch) continue;
    const inland = density(x, z, y) > 0.2;
    if (!inland) {
      if (tufts >= TUFTS) continue;
      tufts++;
      // dune tuft: a few long blades around this point
      for (let k = 0; k < 7; k++) {
        const a = rand() * Math.PI * 2, r = rand() * 0.14;
        const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
        add(bx, bz, heightAt(bx, bz) - 0.02, 0.25 + rand() * 0.3, 0.03 + rand() * 0.012, [1.15, 1.08, 0.62]);
        placed++;
      }
      continue;
    }
    add(x, z, y - 0.02, 0.14 + rand() * 0.2 + 0.2 * patch * patch, 0.05 + rand() * 0.025, greens[Math.floor(rand() * greens.length)]);
    placed++;
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  const meshes = [];
  for (const list of chunks.values()) {
    // shuffle so any prefix (count) is an even thinning
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const im = new THREE.InstancedMesh(bladeGeo, bladeMat, list.length);
    list.forEach(([x, y, z, h, w, yaw, lean, col], i) => {
      e.set(lean * 0.4, yaw, lean * 0.3, 'YXZ');
      m4.compose(p.set(x, y, z), q.setFromEuler(e), s.set(w, h, w));
      im.setMatrixAt(i, m4);
      im.setColorAt(i, c.setRGB(col[0] * (0.9 + rand() * 0.2), col[1] * (0.9 + rand() * 0.2), col[2] * (0.9 + rand() * 0.2)));
    });
    im.computeBoundingSphere();
    im.boundingSphere.radius += 0.8;
    im.receiveShadow = true;
    im.castShadow = false;
    im.userData.total = list.length;
    group.add(im);
    meshes.push(im);
  }

  // ---------- flowers ----------
  const flowerGeo = flowerGeometry();
  const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  const flowerU = { uGlow: { value: 0 } };
  flowerMat.onBeforeCompile = (sh) => {
    patchWind(sh, shared, { ...farU, ...flowerU }, 'attribute float aPart;\nattribute float aGlowK;\nvarying float vPart;\nvarying float vGlowK;');
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vPart = aPart;
vGlowK = aGlowK;
{ // petals open up a little as you come near
  vec4 fb = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float fn = 1.0 - smoothstep(0.8, 3.5, distance(fb.xz, uPlayer.xz));
  if (aPart > 0.5 && aPart < 1.5) transformed.xz *= mix(0.85, 1.3, fn);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nvarying float vPart;\nvarying float vGlowK;\nvarying float vGrassH;\nvarying float vGust;\nvarying float vNear;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 petal = diffuseColor.rgb;
  #ifdef USE_INSTANCING_COLOR
  petal = vColor;
  #endif
  diffuseColor.rgb = vPart < 0.5 ? vec3(0.16, 0.36, 0.12) : (vPart < 1.5 ? petal * (1.0 + 0.3 * vNear) : vec3(1.0, 0.82, 0.3));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += (vPart > 0.5 ? diffuseColor.rgb : vec3(0.0)) * uGlow * vGlowK;`);
  };
  flowerMat.customProgramCacheKey = () => 'ls-flower';
  const flowerCols = [[0.98, 0.45, 0.38], [1.0, 0.82, 0.35], [0.98, 0.95, 0.88], [0.95, 0.58, 0.72], [0.66, 0.6, 0.95], [1.0, 0.62, 0.3]];
  const fl = [];
  tries = 0;
  while (fl.length < 900 && tries < 200000) {
    tries++;
    const x = -22 + rand() * 48, z = -22 + rand() * 40;
    const y = heightAt(x, z);
    if (density(x, z, y) < 0.5 || blocked(x, z)) continue;
    // in little drifts of one colour
    const col = flowerCols[Math.floor((Math.sin(x * 0.5) * 0.5 + 0.5 + Math.cos(z * 0.43) * 0.5 + 0.5) * 3) % flowerCols.length];
    for (let k = 0; k < 4 && fl.length < 900; k++) {
      const bx = x + (rand() - 0.5) * 0.8, bz = z + (rand() - 0.5) * 0.8;
      fl.push([bx, heightAt(bx, bz) - 0.01, bz, 0.18 + rand() * 0.22, col, rand() < 0.35 ? 1 : 0]);
    }
  }
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, fl.length);
  const glowK = new Float32Array(fl.length);
  fl.forEach(([x, y, z, h, col, g], i) => {
    e.set((rand() - 0.5) * 0.3, rand() * 6.28, (rand() - 0.5) * 0.3, 'YXZ');
    const sc = 0.8 + rand() * 0.5;
    m4.compose(p.set(x, y, z), q.setFromEuler(e), s.set(sc, h, sc));
    flowers.setMatrixAt(i, m4);
    flowers.setColorAt(i, c.setRGB(...col));
    glowK[i] = g;
  });
  flowerGeo.setAttribute('aGlowK', new THREE.InstancedBufferAttribute(glowK, 1));
  flowers.computeBoundingSphere();
  flowers.receiveShadow = true;
  group.add(flowers);

  function applyQuality() {
    const k = QUALITY.grassDensity ?? 1;
    for (const im of meshes) im.count = Math.max(0, Math.round(im.userData.total * k));
    flowers.count = Math.round(fl.length * Math.min(1, k * 1.5));
    farU.uFar.value = QUALITY.grassFar ?? 46;
  }
  applyQuality();
  onQualityChange(applyQuality);

  return {
    group,
    blocked,
    // night: 0..1 (flowers glow a little after dark)
    update(night, player) {
      if (player) PLAYER_U.value.set(player.x, player.feet ?? 0, player.z);
      flowerU.uGlow.value = 0.6 * smoothstep(0.4, 0.95, night);
    },
    get blades() { return meshes.reduce((n, m) => n + m.count, 0); },
  };
}
