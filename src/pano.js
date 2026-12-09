// The painted 360° room: one equirectangular painting seen from the middle of the room.
// Drag to look around (with gentle inertia), pinch or scroll to zoom, tap the window or door to go out.
// The sea, sky, curtain and plants move; the lamp glows at night; photos are pinned to the board.
// Same API as room3d.js so main.js can switch between them.
import * as THREE from 'three';

const DEG = Math.PI / 180;

const FRAG = /* glsl */ `
uniform sampler2D uDay, uNightTex, uEdge;
uniform float uHasNight, uVMax, uSeam;
uniform vec3 uFwd, uRight, uUp, uLampDir;
uniform vec2 uTan, uRes;
uniform float uTime, uNight, uRain, uSnow, uCloud, uWind, uSat, uEffects, uFade, uPaint, uLampR;
uniform vec3 uGrade, uLift, uDayGrade, uRoomGrade;
uniform vec4 rWindow, rSea, rSky, rCurtain, rPlant0, rPlant1;
varying vec2 vUv;
const float PI = 3.14159265;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Position inside a rect (0..1, top-down), handling rects that wrap across the seam.
vec2 local(vec2 uv, vec4 r) {
  float x = uv.x, x1 = r.z;
  if (r.x > r.z) { x1 += 1.0; if (x < r.z) x += 1.0; }
  return vec2((x - r.x) / (x1 - r.x), (uv.y - r.y) / (r.w - r.y));
}
float inside(vec2 l, float soft) {
  return smoothstep(0.0, soft, l.x) * smoothstep(0.0, soft, 1.0 - l.x) * smoothstep(0.0, soft, l.y) * smoothstep(0.0, soft, 1.0 - l.y);
}
// Panorama texture lookup (v is top-down), cross-fading the left/right seam.
vec3 tex(sampler2D t, vec2 uv) {
  uv.x = fract(uv.x);
  vec3 c = texture2D(t, vec2(uv.x, 1.0 - uv.y)).rgb;
  float d = min(uv.x, 1.0 - uv.x);
  if (d < uSeam) {
    vec3 m = texture2D(t, vec2(1.0 - uv.x, 1.0 - uv.y)).rgb;
    c = mix(0.5 * (c + m), c, smoothstep(0.0, uSeam, d));
  }
  return c;
}
vec3 gradeWith(vec3 col, vec3 g, vec3 l, float sat) {
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  return mix(vec3(lum), col, sat) * g + l;
}
float rainAt(vec2 sp, float t) {
  float rain = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    vec2 g = sp * vec2(70.0, 10.0) * (1.0 + k * 0.5);
    g.y += t * (9.0 + k * 4.0);
    g.x += g.y * 0.06;
    vec2 cl = floor(g), f = fract(g);
    rain += step(0.55, hash(cl + 3.1)) * (1.0 - smoothstep(0.0, 0.07, abs(f.x - hash(cl)))) * smoothstep(0.0, 0.4, f.y) * (1.0 - smoothstep(0.6, 1.0, f.y));
  }
  return min(rain, 1.0);
}
float snowAt(vec2 sp, float t) {
  float snow = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 g = sp * (9.0 + k * 5.0);
    g.y += t * (0.5 + k * 0.25);
    g.x += sin(t * 0.6 + g.y * 0.8 + k) * 0.35;
    vec2 cl = floor(g), f = fract(g) - 0.5;
    vec2 o = (vec2(hash(cl), hash(cl + 7.7)) - 0.5) * 0.6;
    float rad = 0.03 + 0.05 * hash(cl + 2.2);
    snow += step(0.45, hash(cl + 9.1)) * (1.0 - smoothstep(rad * 0.6, rad, length(f - o)));
  }
  return min(snow, 1.0);
}

void main() {
  vec3 dir = normalize(uFwd + uRight * (vUv.x * 2.0 - 1.0) * uTan.x + uUp * (vUv.y * 2.0 - 1.0) * uTan.y);
  float elev = asin(clamp(dir.y, -1.0, 1.0));
  vec2 uv = vec2(0.5 + atan(dir.x, -dir.z) / (2.0 * PI), 0.5 - elev / (2.0 * uVMax));
  float t = uTime, fx = uEffects;

  // Living details: warp where we read the painting.
  vec2 lc = local(uv, rCurtain);
  float cw = inside(lc, 0.15) * pow(clamp(lc.y, 0.0, 1.0), 1.3);
  float breeze = sin(t * 0.8 + lc.y * 3.0) * 0.6 + sin(t * 1.7 + lc.y * 7.0 + lc.x * 4.0) * 0.4;
  uv.x += breeze * 0.0035 * cw * uWind * fx;
  vec2 p0 = local(uv, rPlant0), p1 = local(uv, rPlant1);
  uv.x += sin(t * 0.7) * 0.0018 * inside(p0, 0.2) * pow(clamp(p0.y, 0.0, 1.0), 1.5) * uWind * fx;
  uv.x += sin(t * 0.6 + 2.0) * 0.0018 * inside(p1, 0.2) * pow(clamp(p1.y, 0.0, 1.0), 1.5) * uWind * fx;
  float sea = inside(local(uv, rSea), 0.08);
  float sky = inside(local(uv, rSky), 0.08);
  float win = inside(local(uv, rWindow), 0.04);
  vec2 q = uv * vec2(260.0, 130.0);
  uv += (vec2(noise(q + vec2(t * 0.8, 0.0)), noise(q + vec2(3.1, t * 0.7))) - 0.5) * 0.0012 * sea * uWind * fx;
  uv.x += sin(t * 0.05) * 0.003 * sky * fx;

  vec3 day = tex(uDay, uv);
  // Above and below the painting: fade into its own blurred edge colors.
  float over = smoothstep(uVMax - 0.08, uVMax + 0.02, abs(elev));
  if (over > 0.0) {
    vec3 edge = texture2D(uEdge, vec2(fract(uv.x), elev > 0.0 ? 0.97 : 0.03)).rgb;
    day = mix(day, edge, over);
  }
  float lum = dot(day, vec3(0.299, 0.587, 0.114));
  float dayAmt = (1.0 - uNight) * (1.0 - uCloud * 0.75);

  // Glints on the sea and dappled light on the walls.
  vec2 gc = floor(uv * vec2(900.0, 450.0));
  day += step(0.97, hash(gc + floor(t * 2.2 + hash(gc) * 7.0))) * smoothstep(0.65, 0.9, lum) * sea * dayAmt * 0.8 * fx;
  day *= 1.0 + (noise(uv * vec2(60.0, 30.0) + vec2(t * 0.12, t * 0.07)) - 0.5) * 0.12 * smoothstep(0.55, 0.85, lum) * (1.0 - win) * dayAmt * fx;

  vec3 col;
  if (uHasNight > 0.5) {
    vec3 night = tex(uNightTex, uv);
    col = mix(gradeWith(day, uDayGrade, vec3(0.0), uSat), night, uNight);
  } else {
    vec3 room = gradeWith(day, uRoomGrade, vec3(0.0), uSat);
    vec3 view = gradeWith(day, uGrade, uLift, uSat);
    col = mix(room, view, win);
    vec2 sc = floor(uv * vec2(700.0, 350.0));
    float star = step(0.99, hash(sc)) * (0.55 + 0.45 * sin(t * 2.0 + hash(sc + 4.0) * 30.0)) * (1.0 - uCloud);
    col = mix(col, vec3(0.025, 0.035, 0.1) + star, sky * uNight * 0.9);
    // The lamp: its glow, and warm light on the room around it.
    float ang = acos(clamp(dot(dir, uLampDir), -1.0, 1.0));
    float near = exp(-pow(ang / (uLampR * 0.25), 2.0)), around = exp(-pow(ang / uLampR, 2.0));
    col += (vec3(1.0, 0.72, 0.38) * near * 0.8 + day * vec3(1.0, 0.62, 0.3) * around * 0.9) * uNight * (1.0 - win * 0.8);
  }

  // Weather only through the window.
  vec2 sp = gl_FragCoord.xy / uRes.y;
  if (uRain > 0.0) col = mix(col, vec3(0.8, 0.86, 1.0), rainAt(sp, t) * 0.35 * uRain * win);
  if (uSnow > 0.0) col = mix(col, vec3(1.0), snowAt(sp, t) * 0.9 * uSnow * win);

  // Paper grain and a gentle vignette.
  col *= 1.0 - uPaint * (0.04 - 0.04 * hash(floor(gl_FragCoord.xy * 0.75)));
  vec2 d = vUv - 0.5;
  col *= 1.0 - dot(d, d) * 0.4;
  col = mix(col, vec3(0.035, 0.028, 0.025), uFade);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function panoTexture(img) {
  const t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false; // no mipmaps: avoids a visible line at the seam
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// A tiny blurred copy of the painting, used to fill above/below its edges.
function edgeTexture(img) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  c.getContext('2d').drawImage(img, 0, 0, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter;
  return t;
}

const vec4 = (r) => new THREE.Vector4(...(r || [-1, -1, -0.5, -0.5]));
const ROOM_NIGHT = [0.3, 0.25, 0.3];

export async function createPano(renderer, { day, night = null, config }) {
  const C = config;
  const aspect = day.naturalWidth / day.naturalHeight;
  const vMax = (C.vMax ?? Math.min(90, 180 / aspect)) * DEG;

  // UV (top-down) ↔ view direction.
  const dirFromUV = (u, v) => {
    const yaw = (u - 0.5) * 2 * Math.PI, el = (0.5 - v) * 2 * vMax;
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el));
  };
  const uvFromDir = (d) => ({ u: (0.5 + Math.atan2(d.x, -d.z) / (2 * Math.PI) + 1) % 1, v: 0.5 - Math.asin(Math.max(-1, Math.min(1, d.y))) / (2 * vMax) });
  const inRect = (p, r) => {
    if (!r) return false;
    let x = p.u, x1 = r[2];
    if (r[0] > r[2]) { x1 += 1; if (x < r[2]) x += 1; }
    return x >= r[0] && x <= x1 && p.v >= r[1] && p.v <= r[3];
  };
  const rectCenter = (r) => {
    let u1 = r[2];
    if (r[0] > r[2]) u1 += 1;
    return { u: ((r[0] + u1) / 2) % 1, v: (r[1] + r[3]) / 2, w: u1 - r[0], h: r[3] - r[1] };
  };

  const U = {
    uDay: { value: panoTexture(day) },
    uNightTex: { value: night ? panoTexture(night) : null },
    uEdge: { value: edgeTexture(day) },
    uHasNight: { value: night ? 1 : 0 },
    uVMax: { value: vMax },
    uSeam: { value: C.seamBlend ?? 0.006 },
    uFwd: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() },
    uTan: { value: new THREE.Vector2(1, 1) }, uRes: { value: new THREE.Vector2(1, 1) },
    uLampDir: { value: C.lamp ? dirFromUV(C.lamp.u, C.lamp.v) : new THREE.Vector3(0, -1, 0) },
    uLampR: { value: C.lamp?.radius ?? 0.35 },
    uTime: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uCloud: { value: 0 },
    uWind: { value: 1 }, uSat: { value: 1 }, uEffects: { value: 1 }, uFade: { value: 0 }, uPaint: { value: 1 },
    uGrade: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3() },
    uDayGrade: { value: new THREE.Vector3(1, 1, 1) }, uRoomGrade: { value: new THREE.Vector3(1, 1, 1) },
    rWindow: { value: vec4(C.window) }, rSea: { value: vec4(C.sea) }, rSky: { value: vec4(C.sky) }, rCurtain: { value: vec4(C.curtain) },
    rPlant0: { value: vec4(C.plants?.[0]) }, rPlant1: { value: vec4(C.plants?.[1]) },
  };

  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  }));
  quad.frustumCulled = false;
  quad.renderOrder = -1;
  scene.add(quad);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.01, 50);

  // ---- Photo board: a flat board floating just in front of the painted one ----
  const rows = C.boardGrid?.rows ?? 3, cols = C.boardGrid?.cols ?? 4;
  const board = new THREE.Group();
  const photoGroup = new THREE.Group();
  board.add(photoGroup);
  scene.add(board);
  const photoTint = new THREE.Color(1, 1, 1);
  const frameMat = new THREE.MeshBasicMaterial({ color: 0xfbf6ea, depthTest: false });
  frameMat.color = photoTint;
  const clipMat = new THREE.MeshBasicMaterial({ color: 0xc9935a, depthTest: false });
  let boardC = null, cellW = 0, cellH = 0;
  if (C.board) {
    boardC = rectCenter(C.board);
    const D = 2;
    const wAng = boardC.w * 2 * Math.PI, hAng = boardC.h * 2 * vMax;
    const bw = 2 * D * Math.tan(wAng / 2), bh = 2 * D * Math.tan(hAng / 2);
    board.position.copy(dirFromUV(boardC.u, boardC.v).multiplyScalar(D));
    board.lookAt(0, 0, 0);
    cellW = bw / cols; cellH = bh / rows;
  }
  let pop = null;

  // ---- View state ----
  const view = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, vyaw: 0, vpitch: 0, fov: 70, tfov: 70 };
  let size = { w: 1, h: 1 };
  const fovRange = () => (size.w / size.h < 1 ? [45, 95] : [40, 85]);
  const defaultFov = () => (size.w / size.h < 1 ? 78 : 62);
  const pointers = new Map();
  let gesture = null;

  function rayFromScreen(x, y) {
    const nx = (x / size.w) * 2 - 1, ny = -(y / size.h) * 2 + 1;
    return U.uFwd.value.clone()
      .addScaledVector(U.uRight.value, nx * U.uTan.value.x)
      .addScaledVector(U.uUp.value, ny * U.uTan.value.y)
      .normalize();
  }

  const pano = {
    slotCount: C.board ? rows * cols : 0,
    resize(w, h, pr) {
      size = { w, h };
      U.uRes.value.set(w * pr, h * pr);
      camera.aspect = w / h;
      const [a, b] = fovRange();
      view.fov = view.tfov = Math.max(a, Math.min(b, view.tfov || defaultFov()));
    },
    setQuality({ paintOn }) { if (paintOn !== undefined) U.uPaint.value = paintOn ? 1 : 0; },
    setLook(L) {
      U.uNight.value = L.night;
      U.uGrade.value.set(...L.grade);
      U.uLift.value.set(...L.lift);
      U.uSat.value = L.sat;
      U.uCloud.value = L.cloud;
      U.uRain.value = L.rain;
      U.uSnow.value = L.snow;
      U.uWind.value = L.wind;
      U.uDayGrade.value.set(L.grade[0] / 1.03, L.grade[1] / 1.01, L.grade[2] / 0.98);
      const rg = L.grade.map((g, i) => (g / [1.03, 1.01, 0.98][i]) * (1 - L.night * 0.9) + ROOM_NIGHT[i] * L.night * 0.9);
      U.uRoomGrade.value.set(...rg);
      photoTint.setRGB(1, 1, 1).lerp(new THREE.Color(0.32, 0.27, 0.25), L.night);
    },
    setFade(f) { U.uFade.value = f; },
    setEffects(on) { U.uEffects.value = on ? 1 : 0; },
    setPhotos(images) {
      photoGroup.clear();
      images.slice(0, pano.slotCount).forEach((img, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const s = Math.min(cellW / 0.2, cellH / 0.24) * 0.82; // polaroid scale to fit a cell
        const g = new THREE.Group();
        g.position.set((c + 0.5) * cellW - (cols * cellW) / 2, (rows * cellH) / 2 - (r + 0.5) * cellH, 0.002);
        g.rotation.z = (((i * 37) % 7) - 3) * 0.015;
        g.scale.setScalar(s);
        const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), frameMat);
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        const pm = new THREE.MeshBasicMaterial({ map: tex, depthTest: false });
        pm.color = photoTint;
        const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), pm);
        photo.position.set(0, 0.015, 0.001);
        const clip = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.045), clipMat);
        clip.position.set(0, 0.12, 0.002);
        frame.renderOrder = 1; photo.renderOrder = 2; clip.renderOrder = 3;
        g.add(frame, photo, clip);
        photoGroup.add(g);
      });
    },
    // Turn to the board and make the newest photo pop.
    focusWall(index) {
      if (!boardC) return;
      const d = dirFromUV(boardC.u, boardC.v);
      view.tyaw = view.yaw + wrapAngle(Math.atan2(d.x, -d.z) - view.yaw);
      view.tpitch = Math.asin(d.y);
      view.vyaw = view.vpitch = 0;
      // Zoom so the whole board fits, across and up-down.
      const [lo, hi] = fovRange();
      const needV = boardC.h * 2 * vMax * 1.35;
      const needH = boardC.w * 2 * Math.PI * 1.2;
      const fromH = 2 * Math.atan(Math.tan(needH / 2) / (size.w / size.h));
      view.tfov = Math.max(lo, Math.min(hi, Math.max(needV, fromH) / DEG));
      const g = photoGroup.children[index];
      if (g) pop = { g, s: g.scale.x, t: 0 };
    },
    enterPose() {
      Object.assign(view, { yaw: 0, tyaw: 0, pitch: -0.05, tpitch: -0.05, vyaw: 0, vpitch: 0, fov: defaultFov(), tfov: defaultFov() });
    },
    lookAt(yaw, pitch = 0) { // used by tests
      Object.assign(view, { yaw, tyaw: yaw, pitch, tpitch: pitch, vyaw: 0, vpitch: 0 });
    },
    pointerDown(e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
      view.vyaw = view.vpitch = 0;
      if (pointers.size === 1) gesture = { moved: 0 };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        gesture = { pinch: Math.hypot(a.x - b.x, a.y - b.y), moved: 99 };
      }
    },
    pointerMove(e) {
      const p = pointers.get(e.pointerId);
      if (!p || !gesture) return;
      const now = performance.now();
      const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(1, now - p.t) / 1000;
      p.x = e.clientX; p.y = e.clientY; p.t = now;
      if (pointers.size === 1) {
        gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
        // Grab the painting: it follows your finger.
        const k = (2 * Math.atan(U.uTan.value.y)) / size.h;
        view.tyaw -= dx * k;
        view.tpitch = clampPitch(view.tpitch + dy * k);
        view.vyaw = (-dx * k) / dt;
        view.vpitch = (dy * k) / dt;
      } else if (pointers.size === 2 && gesture.pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const [lo, hi] = fovRange();
        view.tfov = Math.max(lo, Math.min(hi, view.tfov * (gesture.pinch / d)));
        gesture.pinch = d;
      }
    },
    pointerUp(e) {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (!p || !gesture) return null;
      const tap = gesture.moved < 8 && pointers.size === 0;
      if (pointers.size === 0) gesture = null;
      if (!tap) {
        // Keep gliding only if the finger was still moving when lifted.
        if (performance.now() - p.t > 80) view.vyaw = view.vpitch = 0;
        return null;
      }
      view.vyaw = view.vpitch = 0;
      const hit = uvFromDir(rayFromScreen(e.clientX, e.clientY));
      if (inRect(hit, C.window)) return 'window';
      if (inRect(hit, C.door)) return 'door';
      if (inRect(hit, C.board)) pano.focusWall(-1);
      return null;
    },
    wheel(e) {
      const [lo, hi] = fovRange();
      view.tfov = Math.max(lo, Math.min(hi, view.tfov + e.deltaY * 0.04));
    },
    render(dt, elapsed) {
      U.uTime.value = elapsed;
      // Inertia after a flick, then smooth follow.
      if (!gesture) {
        view.tyaw += view.vyaw * dt;
        view.tpitch = clampPitch(view.tpitch + view.vpitch * dt);
        const decay = Math.exp(-dt * 4);
        view.vyaw *= decay; view.vpitch *= decay;
      }
      const k = Math.min(1, dt * 10);
      view.yaw += (view.tyaw - view.yaw) * k;
      view.pitch += (view.tpitch - view.pitch) * k;
      view.fov += (view.tfov - view.fov) * Math.min(1, dt * 8);

      camera.fov = view.fov;
      camera.updateProjectionMatrix();
      camera.position.set(0, 0, 0);
      const cp = Math.cos(view.pitch);
      camera.lookAt(Math.sin(view.yaw) * cp, Math.sin(view.pitch), -Math.cos(view.yaw) * cp);
      camera.updateMatrixWorld();
      const m = camera.matrixWorld.elements;
      U.uRight.value.set(m[0], m[1], m[2]);
      U.uUp.value.set(m[4], m[5], m[6]);
      U.uFwd.value.set(-m[8], -m[9], -m[10]);
      const th = Math.tan((view.fov * DEG) / 2);
      U.uTan.value.set(th * camera.aspect, th);

      if (pop) {
        pop.t = Math.min(1, pop.t + dt * 1.5);
        const e2 = 1 - Math.pow(1 - pop.t, 3);
        pop.g.scale.setScalar(pop.s * (0.2 + 0.8 * e2 + Math.sin(pop.t * Math.PI) * 0.15));
        if (pop.t >= 1) pop = null;
      }
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };

  function clampPitch(p) { return Math.max(-75 * DEG, Math.min(75 * DEG, p)); }
  function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  return pano;
}
