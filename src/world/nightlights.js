// Warm lights for the evening outside: festoon bulbs under the porch eave, the porch lantern, little path
// lanterns down to the pier and one on its end post, soft glows at the hut's windows, paper lanterns
// drifting far out on the lagoon (with long shimmering reflections), and fireflies over the bushes.
// No real lights are added: everything is emissive + additive glow, tuned for the night exposure.
import * as THREE from 'three';
import { HUT, PIER } from './layout.js';
import { createGlow, glowSprite } from './glow.js';
import { mulberry32, smoothstep } from './noise.js';
import { QUALITY, onQualityChange } from './quality.js';

export function createNightLights({ hut, heightAt, getWaterHeight, collision = null, bushSpots = [] }) {
  const group = new THREE.Group();
  group.name = 'nightlights';
  const D = HUT.d / 2, W = HUT.w / 2, T = HUT.wall;
  const F = HUT.floorY, Yt = F + HUT.height;
  const PZ = HUT.z + D + T + HUT.porchDepth;
  const warm = new THREE.Color(1, 0.6, 0.28);

  // --- Festoon bulbs under the porch's front beam (three shallow swags) ---
  const bulbPts = [];
  {
    const y0 = Yt - 0.2, z = PZ - 0.1, x0 = HUT.x - W - T + 0.1, x1 = HUT.x + W + T - 0.1;
    const n = 21;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const sw = (t * 3) % 1;
      bulbPts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 - 0.22 * Math.sin(Math.PI * sw), z));
    }
    const curve = new THREE.CatmullRomCurve3(bulbPts);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.005, 4), new THREE.MeshStandardMaterial({ color: 0x2a221c, roughness: 0.9 }));
    group.add(wire);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 10, 8).scale(1, 1.25, 1), bulbMat, bulbPts.length);
  bulbPts.forEach((p, i) => bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y - 0.04, p.z)));
  group.add(bulbs);
  const bulbGlow = createGlow(bulbPts.map((p) => p.clone().setY(p.y - 0.04)), { size: 0.45, color: warm });
  group.add(bulbGlow.points);

  // --- Lanterns: porch (by the door), path to the pier, pier end ---
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.7 });
  const lanternSpots = [];
  function lantern(x, y, z, post = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12), lanternMat);
    glass.position.y = 0.1;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.07, 12), frameMat);
    cap.position.y = 0.215;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 12), frameMat);
    base.position.y = 0.012;
    g.add(glass, cap, base);
    if (post > 0) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, post, 8), frameMat);
      p.position.y = -post / 2;
      p.castShadow = true;
      g.add(p);
    }
    group.add(g);
    lanternSpots.push(new THREE.Vector3(x, y + 0.1, z));
  }
  lantern(hut.porchLampPos.x, hut.porchLampPos.y - 0.12, hut.porchLampPos.z);
  const doorX = HUT.x + (HUT.door.x0 + HUT.door.x1) / 2;
  const pathPts = [[doorX - 0.95, PZ + 1.3], [doorX + 2.2, PZ + 3.2], [PIER.x - 1.25, PIER.z0 - 0.4]];
  for (const [x, z] of pathPts) {
    const y = heightAt(x, z) + 0.75;
    lantern(x, y, z, 0.75);
    collision?.addCircle({ x, z, r: 0.12, bottom: y - 0.8, top: y + 0.3 });
  }
  lantern(PIER.x + PIER.width / 2 + 0.02, PIER.deckY + 0.86, PIER.z1 - 0.1);
  const lanternGlow = createGlow(lanternSpots, { size: 1.1, color: warm, flicker: 0.6 });
  group.add(lanternGlow.points);

  // --- Window glows (seen from outside) ---
  const winSpots = [], winSizes = [];
  const wo = HUT.window, sw = HUT.sideWindow, ww = HUT.westWindow, bw = HUT.backWindow;
  winSpots.push(new THREE.Vector3(HUT.x + (wo.x0 + wo.x1) / 2, F + (wo.sill + wo.top) / 2, HUT.z + D + T + 0.15)); winSizes.push(2.6);
  winSpots.push(new THREE.Vector3(HUT.x + W + T + 0.15, F + (sw.sill + sw.top) / 2, HUT.z + (sw.z0 + sw.z1) / 2)); winSizes.push(1.6);
  winSpots.push(new THREE.Vector3(HUT.x - W - T - 0.15, F + (ww.sill + ww.top) / 2, HUT.z + (ww.z0 + ww.z1) / 2)); winSizes.push(1.7);
  winSpots.push(new THREE.Vector3(HUT.x + (bw.x0 + bw.x1) / 2, F + (bw.sill + bw.top) / 2, HUT.z - D - T - 0.15)); winSizes.push(1.4);
  const windowGlow = createGlow(winSpots, { size: winSizes, color: new THREE.Color(1, 0.66, 0.34) });
  group.add(windowGlow.points);

  // --- Paper lanterns drifting far out on the lagoon ---
  const rand = mulberry32(1234);
  const SEA = 16;
  const sea = [];
  for (let i = 0; i < SEA; i++) {
    const a = -0.55 + rand() * 1.7; // mostly south, in the big window's view
    const r = 32 + rand() * 70;
    sea.push({ x: Math.sin(a) * r, z: Math.cos(a) * r + 6, ph: rand() * 6.28, sp: 0.03 + rand() * 0.04, s: 0.8 + rand() * 0.5 });
  }
  const paperMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const paper = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 10), paperMat, SEA);
  paper.frustumCulled = false;
  group.add(paper);
  const seaGlow = createGlow(sea.map(() => new THREE.Vector3()), { size: 2.2, color: new THREE.Color(1, 0.58, 0.26), flicker: 0.5 });
  group.add(seaGlow.points);
  // reflections: long soft streaks on the water toward the viewer
  const reflMat = new THREE.MeshBasicMaterial({ map: glowSprite(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const reflGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const refl = new THREE.InstancedMesh(reflGeo, reflMat, SEA + lanternSpots.length);
  refl.frustumCulled = false;
  refl.renderOrder = 11;
  for (let i = 0; i < refl.count; i++) refl.setColorAt(i, new THREE.Color(0, 0, 0)); // allocate instance colours up front
  group.add(refl);

  // --- Fireflies over the bushes and the meadow ---
  const MAXF = 300;
  const homes = new Float32Array(MAXF * 3), seeds = new Float32Array(MAXF);
  const spots = bushSpots.length ? bushSpots : [new THREE.Vector3(HUT.x, heightAt(HUT.x, HUT.z - 5), HUT.z - 5)];
  const nearHut = (x, z) => x > HUT.x - W - T - 1.3 && x < HUT.x + W + T + 1.3 && z > HUT.z - D - T - 1.3 && z < PZ + 1.0;
  for (let i = 0; i < MAXF; i++) {
    let b, x, z, tries = 0;
    do {
      b = spots[Math.floor(rand() * spots.length)];
      x = b.x + (rand() - 0.5) * 3.5; z = b.z + (rand() - 0.5) * 3.5;
    } while (nearHut(x, z) && tries++ < 20);
    homes.set([x, heightAt(x, z) + 0.3 + rand() * 1.5, z], i * 3);
    seeds[i] = rand();
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(homes, 3));
  fg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const fu = { uTime: { value: 0 }, uI: { value: 0 }, uScale: { value: 800 }, uMap: { value: glowSprite() } };
  const fireflyMat = new THREE.ShaderMaterial({
    uniforms: fu,
    vertexShader: /* glsl */ `
uniform float uTime, uI, uScale;
attribute float aSeed;
varying float vB;
void main() {
  float s = aSeed * 6.2831;
  vec3 p = position + vec3(sin(uTime * (0.21 + aSeed * 0.2) + s) * 0.9, sin(uTime * (0.37 + aSeed * 0.3) + s * 2.0) * 0.35, cos(uTime * (0.17 + aSeed * 0.25) + s * 3.0) * 0.9);
  float blink = pow(max(0.0, sin(uTime * (0.5 + aSeed * 0.9) + s * 7.0)), 3.0);
  vB = blink * uI;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (0.05 + 0.13 * blink) * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uMap;
varying float vB;
void main() {
  float a = texture2D(uMap, gl_PointCoord).r;
  gl_FragColor = vec4(vec3(0.85, 1.0, 0.42) * a * vB * 3.0, 1.0);
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const fireflies = new THREE.Points(fg, fireflyMat);
  fireflies.frustumCulled = false;
  fireflies.renderOrder = 12;
  group.add(fireflies);
  const applyQuality = () => fg.setDrawRange(0, Math.min(MAXF, QUALITY.fireflies ?? 200));
  applyQuality();
  onQualityChange(applyQuality);

  const tmpC = new THREE.Color();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  const seaPos = seaGlow.points.geometry.attributes.position;
  return {
    group,
    // lamps: 0..1 (evening), night: 0..1, rain: 0..1, windowLight: 0..1 (room lamps), cam: camera
    update(t, { lamps, night, rain, windowLight, cam, viewPx, fov, inside = 0 }) {
      const L = lamps;
      bulbMat.color.setRGB(1, 0.86, 0.66).lerp(new THREE.Color(1, 0.66, 0.34), L).multiplyScalar(0.55 + 5 * L);
      bulbGlow.update(t, 0.5 * L, viewPx, fov);
      lanternMat.color.setRGB(1, 0.7, 0.4).multiplyScalar(0.25 + 4 * L);
      lanternGlow.update(t, 0.55 * L, viewPx, fov);
      windowGlow.update(t, 0.3 * windowLight * smoothstep(0.2, 0.8, night) * (1 - inside), viewPx, fov); // (seen from outside only; `inside` is the eased blend)
      // sea lanterns: only after dusk, fewer in the rain
      const S = smoothstep(0.45, 0.9, night) * (1 - 0.7 * rain);
      paper.visible = S > 0.01;
      paperMat.color.setRGB(1, 0.62, 0.3).multiplyScalar(4 * S);
      let k = 0;
      sea.forEach((l, i) => {
        const x = l.x + Math.sin(t * l.sp + l.ph) * 3, z = l.z + Math.cos(t * l.sp * 0.7 + l.ph) * 2;
        const y = getWaterHeight(x, z) + 0.2 + 0.03 * Math.sin(t * 1.3 + l.ph);
        m4.compose(pv.set(x, y, z), q.setFromAxisAngle(yAxis, l.ph), sv.setScalar(l.s));
        paper.setMatrixAt(i, m4);
        seaPos.setXYZ(i, x, y + 0.05, z);
      });
      paper.instanceMatrix.needsUpdate = true;
      seaPos.needsUpdate = true;
      seaGlow.update(t, 0.6 * S, viewPx, fov);
      // reflection streaks (sea lanterns + the pier-end and path lanterns), stretched toward the camera
      const addRefl = (x, z, len, wid, inten) => {
        const dx = cam.position.x - x, dz = cam.position.z - z;
        const yaw = Math.atan2(dx, dz);
        const d = Math.hypot(dx, dz);
        if (d < 2) return;
        const off = Math.min(len * 0.5, d * 0.4);
        m4.compose(pv.set(x + (dx / d) * off, getWaterHeight(x, z) + 0.03, z + (dz / d) * off), q.setFromAxisAngle(yAxis, yaw), sv.set(wid, 1, len));
        refl.setMatrixAt(k, m4);
        refl.setColorAt(k, tmpC.setRGB(1, 0.6, 0.28).multiplyScalar(inten));
        k++;
      };
      for (const l of sea) addRefl(l.x + Math.sin(t * l.sp + l.ph) * 3, l.z + Math.cos(t * l.sp * 0.7 + l.ph) * 2, 3.2 * l.s + 2, 0.7 * l.s, 0.5 * S);
      for (const p of lanternSpots) if (getWaterHeight(p.x, p.z) > heightAt(p.x, p.z) + 0.3) addRefl(p.x, p.z, 3.5, 0.6, 0.4 * L);
      refl.count = k;
      refl.instanceMatrix.needsUpdate = true;
      if (refl.instanceColor) refl.instanceColor.needsUpdate = true;
      refl.visible = k > 0 && (S > 0.01 || L > 0.01);
      // fireflies at dusk and night, resting in the rain
      fu.uTime.value = t;
      fu.uI.value = smoothstep(0.3, 0.85, night) * (1 - rain);
      fu.uScale.value = viewPx / (2 * Math.tan((fov * Math.PI) / 360));
      fireflies.visible = fu.uI.value > 0.01;
    },
  };
}
