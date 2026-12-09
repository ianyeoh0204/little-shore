// The 3D room: built in Blender with baked day and night light, shown through a painterly filter.
// Drag to look around, tap the floor to walk there, pinch or scroll to step forward/back,
// tap the window or the door to go outside. The sea, sky, curtain and plants move.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const EYE = 1.35;
// Room bounds in app coordinates (x right, z toward the door). Furniture to step around.
const BOUNDS = { x0: -1.6, x1: 1.6, z0: -1.25, z1: 1.45 };
const BLOCKERS = [
  { x0: -2.0, x1: -0.8, z0: -1.0, z1: 1.3, push: { x: -0.65 } }, // bed
  { x0: 1.0, x1: 2.0, z0: -1.5, z1: 0.05, push: { x: 0.85 } }, // desk and chair
  { x0: -2.0, x1: -1.0, z0: -1.65, z1: -1.2, push: { z: -1.05 } }, // bookshelf
];

const ROOM_VERT = /* glsl */ `
attribute vec4 _day;
attribute vec4 _night;
uniform float uTime, uWind, uKind; // kind: 0 still, 1 curtain, 2 hanging plants
varying vec3 vDay, vNight;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  if (uKind > 0.5 && uKind < 1.5) {
    // Curtain: fixed at the rod, free at the hem; breathes in and out of the window.
    float a = clamp((2.32 - w.y) / 1.55, 0.0, 1.0);
    a *= a;
    w.z += (sin(uTime * 0.8 + w.x * 3.0 + w.y * 1.5) * 0.06 + sin(uTime * 1.9 + w.x * 7.0) * 0.02) * a * uWind;
    w.x += sin(uTime * 0.6 + w.y * 2.0) * 0.03 * a * uWind;
  } else if (uKind > 1.5) {
    // Hanging plants swing from the ceiling.
    float a = clamp(2.6 - w.y, 0.0, 1.4);
    w.x += sin(uTime * 0.7 + w.z) * 0.03 * a * uWind;
    w.z += sin(uTime * 0.55 + 1.0 + w.x) * 0.022 * a * uWind;
  }
  vDay = pow(_day.rgb, vec3(2.2));
  vNight = pow(_night.rgb, vec3(2.2));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const ROOM_FRAG = /* glsl */ `
uniform float uNight;
uniform vec3 uDayGrade;
varying vec3 vDay, vNight;
void main() {
  vec3 col = mix(vDay * uDayGrade, vNight, uNight);
  // Richer, sunnier colors like the storybook reference.
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, 1.35);
  col = max(col, 0.0);
  col = col * col * (3.0 - 2.0 * col) * 0.35 + col * 0.65; // a little contrast
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// Sky colors by sun altitude (degrees).
const SKY = [
  { alt: -18, top: '#070b22', hor: '#151d44', sea: '#0b1636', glow: '#000000' },
  { alt: -6, top: '#1d2559', hor: '#6c5a8e', sea: '#1d2f5a', glow: '#3a2a55' },
  { alt: -1, top: '#3b4f8f', hor: '#f19a7b', sea: '#2d5a86', glow: '#ff9a6a' },
  { alt: 6, top: '#5f9de0', hor: '#ffd1a1', sea: '#2f8fc0', glow: '#ffd2a0' },
  { alt: 25, top: '#3f8fe8', hor: '#bfe6ff', sea: '#1fa3d0', glow: '#fff3df' },
].map((k) => ({ alt: k.alt, top: new THREE.Color(k.top), hor: new THREE.Color(k.hor), sea: new THREE.Color(k.sea), glow: new THREE.Color(k.glow) }));

function skyAt(altDeg) {
  let a = SKY[0], b = SKY[SKY.length - 1], t = 0;
  if (altDeg <= a.alt) b = a;
  else if (altDeg >= b.alt) a = b;
  else for (let i = 0; i < SKY.length - 1; i++) if (altDeg >= SKY[i].alt && altDeg <= SKY[i + 1].alt) { a = SKY[i]; b = SKY[i + 1]; t = (altDeg - a.alt) / (b.alt - a.alt); break; }
  const mix = (k) => a[k].clone().lerp(b[k], t);
  return { top: mix('top'), hor: mix('hor'), sea: mix('sea'), glow: mix('glow') };
}

const POST_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uFade, uPaint, uTime;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Kuwahara filter: for each pixel, keep the average of the calmest neighbouring patch.
// Flattens detail into brush-like strokes while keeping edges.
vec3 kuwahara(vec2 uv) {
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  const int R = 3;
  for (int j = -R; j <= R; j++) {
    for (int i = -R; i <= R; i++) {
      vec3 c = texture2D(tScene, uv + vec2(float(i), float(j)) * uTexel).rgb;
      vec3 c2 = c * c;
      if (i <= 0 && j <= 0) { m[0] += c; s[0] += c2; }
      if (i >= 0 && j <= 0) { m[1] += c; s[1] += c2; }
      if (i <= 0 && j >= 0) { m[2] += c; s[2] += c2; }
      if (i >= 0 && j >= 0) { m[3] += c; s[3] += c2; }
    }
  }
  // Blend the patches by how calm they are (instead of picking one), so strokes stay soft, not blocky.
  float n = float((R + 1) * (R + 1));
  vec3 col = vec3(0.0);
  float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    vec3 mu = m[k] / n;
    vec3 v = abs(s[k] / n - mu * mu);
    float sig = (v.r + v.g + v.b) * 120.0;
    float w = 1.0 / (1.0 + sig * sig * sig * sig);
    col += mu * w;
    wsum += w;
  }
  return col / wsum;
}

void main() {
  vec3 col = uPaint > 0.5 ? kuwahara(vUv) : texture2D(tScene, vUv).rgb;
  // Paper grain and soft pigment variation.
  float grain = hash(floor(gl_FragCoord.xy * 0.75));
  float blot = hash(floor(gl_FragCoord.xy / 9.0) + floor(uTime * 0.0));
  col *= 0.95 + 0.05 * grain + 0.03 * (blot - 0.5) * uPaint;
  // Gentle vignette.
  vec2 d = vUv - 0.5;
  col *= 1.0 - dot(d, d) * 0.45;
  col = mix(col, vec3(0.035, 0.028, 0.025), uFade);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export async function createRoom3D(renderer, url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const scene = new THREE.Scene();
  const root = gltf.scene;
  scene.add(root);

  const common = { uTime: { value: 0 }, uWind: { value: 1 }, uNight: { value: 0 }, uDayGrade: { value: new THREE.Vector3(1, 1, 1) } };
  const kinds = { static: 0, curtain: 1, hang: 2 };
  let staticMesh = null;
  const marks = {};
  root.traverse((o) => {
    if (o.isMesh) {
      o.material = new THREE.ShaderMaterial({
        uniforms: { ...common, uKind: { value: kinds[o.name] ?? 0 } },
        vertexShader: ROOM_VERT,
        fragmentShader: ROOM_FRAG,
        side: THREE.DoubleSide,
      });
      o.frustumCulled = false;
      if (o.name === 'static') staticMesh = o;
    } else if (o.name) {
      marks[o.name] = o.getWorldPosition(new THREE.Vector3());
    }
  });
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (!o.isMesh && o.name) marks[o.name] = o.getWorldPosition(new THREE.Vector3()); });

  // ---- Outside the window: sky, sea, a far island ----
  const sky = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sea: { value: new THREE.Color() }, night: common.uNight, cloud: { value: 0 }, time: common.uTime };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: sky,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 top, hor, glow; uniform float night, cloud, time; varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(hor, top, pow(h, 0.5));
          col += glow * pow(max(0.0, 1.0 - abs(d.y - 0.05) * 6.0), 2.0) * 0.25 * (1.0 - night);
          // Soft painted clouds drifting.
          vec2 cp = d.xz / max(d.y, 0.08) * 1.6 + vec2(time * 0.01, 0.0);
          float c = smoothstep(0.55, 0.85, noise(cp) * 0.65 + noise(cp * 2.3) * 0.35);
          col = mix(col, mix(vec3(1.0), hor, 0.25) * (1.0 - night * 0.85), c * smoothstep(0.02, 0.15, d.y) * (0.7 + cloud * 0.3));
          float star = step(0.996, hash(floor(d.xz / max(d.y, 0.1) * 60.0))) * night * (1.0 - cloud) * step(0.05, d.y);
          gl_FragColor = vec4(col + star, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -1;
  scene.add(dome);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: sky,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 hor, sea, glow; uniform float night, cloud, time; varying vec3 vW;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float dist = length(vW.xz - vec2(0.0, -1.6));
          vec3 shallow = sea * vec3(0.6, 1.25, 1.1) + vec3(0.02, 0.08, 0.06) * (1.0 - night);
          vec3 col = mix(shallow, sea, smoothstep(2.0, 14.0, dist));
          // Wave bands and glints.
          float band = sin(vW.z * 3.0 + sin(vW.x * 0.7) * 1.5 + time * 1.2) * 0.5 + 0.5;
          col *= 0.94 + band * 0.08;
          vec2 g = floor(vW.xz * vec2(3.0, 6.0) + vec2(time * 0.3, 0.0));
          float blink = step(0.985, hash(g + floor(time * 2.0 + hash(g) * 5.0)));
          col += blink * glow * 0.8 * (1.0 - cloud) * smoothstep(3.0, 8.0, dist);
          col = mix(col, hor, smoothstep(25.0, 85.0, dist));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sea.position.y = -1.1;
  scene.add(sea);

  // A far island so the view isn't empty.
  const isle = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: sky,
    vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 hor; uniform float night; varying float vH;
      void main() {
        vec3 c = mix(vec3(0.20, 0.42, 0.22), vec3(0.42, 0.62, 0.30), vH);
        c = mix(c, hor, 0.35) * (1.0 - night * 0.93);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  isle.scale.set(5, 1.8, 2.5);
  isle.position.set(9, -1.1, -32);
  scene.add(isle);

  // Rain and snow outside the window.
  const N = 500;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 8;
    pos[i * 3 + 1] = Math.random() * 5 - 1;
    pos[i * 3 + 2] = -1.9 - Math.random() * 6;
  }
  const precipGeo = new THREE.BufferGeometry();
  precipGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const precip = new THREE.Points(precipGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.035, transparent: true, opacity: 0.85, depthWrite: false }));
  precip.visible = false;
  scene.add(precip);
  let precipKind = 'clear';

  // ---- Photo wall ----
  // Fill the board like reading a page: top row first, left to right as you face it (+z is to the right).
  const slots = Object.keys(marks).filter((k) => k.startsWith('slot_')).map((k) => marks[k])
    .sort((a, b) => (Math.abs(a.y - b.y) > 0.05 ? b.y - a.y : a.z - b.z));
  const photoGroup = new THREE.Group();
  scene.add(photoGroup);
  const photoTint = new THREE.Color(1, 1, 1);
  const frameMat = new THREE.MeshBasicMaterial({ color: 0xfbf6ea });
  frameMat.color = photoTint;
  let pop = null;

  // ---- Camera and post-processing ----
  const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 200);
  const view = { x: 0.1, z: 1.25, yaw: 0, pitch: -0.04, tx: 0.1, tz: 1.25, tyaw: 0, tpitch: -0.04 };
  let rt = null, scale = 0.8, paint = 1, fade = 0;
  const post = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null }, uTexel: { value: new THREE.Vector2() }, uFade: { value: 0 }, uPaint: { value: 1 }, uTime: common.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: POST_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const postScene = new THREE.Scene();
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let size = { w: 1, h: 1, pr: 1 };

  function makeTarget() {
    rt?.dispose();
    const w = Math.max(64, Math.round(size.w * size.pr * scale)), h = Math.max(64, Math.round(size.h * size.pr * scale));
    rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 });
    rt.texture.minFilter = THREE.LinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    post.uniforms.tScene.value = rt.texture;
    post.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  function clampSpot(x, z) {
    x = Math.max(BOUNDS.x0, Math.min(BOUNDS.x1, x));
    z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, z));
    for (const b of BLOCKERS) {
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) {
        if (b.push.x !== undefined) x = b.push.x;
        if (b.push.z !== undefined) z = b.push.z;
      }
    }
    return { x, z };
  }

  const ray = new THREE.Raycaster();
  const pointers = new Map();
  let gesture = null;

  const room = {
    marks,
    slotCount: slots.length,
    resize(w, h, pr) {
      size = { w, h, pr };
      camera.aspect = w / h;
      camera.fov = w / h < 1 ? 72 : 60;
      camera.updateProjectionMatrix();
      makeTarget();
    },
    setQuality({ paintOn, renderScale }) {
      if (paintOn !== undefined) { paint = paintOn ? 1 : 0; post.uniforms.uPaint.value = paint; }
      if (renderScale !== undefined) { scale = renderScale; makeTarget(); }
    },
    setLook(L) {
      common.uNight.value = L.night;
      const g = L.grade;
      // Day grade relative to plain daylight so golden hour and weather tint the baked light.
      common.uDayGrade.value.set(g[0] / 1.03, g[1] / 1.01, g[2] / 0.98);
      common.uWind.value = L.wind;
      const s = skyAt(L.altDeg);
      const gray = new THREE.Color(0.6, 0.64, 0.7).multiplyScalar(1 - L.night * 0.85);
      sky.top.value.copy(s.top).lerp(gray, L.cloud * 0.8);
      sky.hor.value.copy(s.hor).lerp(gray, L.cloud * 0.6);
      sky.sea.value.copy(s.sea).lerp(gray.clone().multiplyScalar(0.7), L.cloud * 0.4);
      sky.glow.value.copy(s.glow);
      sky.cloud.value = L.cloud;
      photoTint.setRGB(1, 1, 1).lerp(new THREE.Color(0.32, 0.27, 0.25), L.night);
      precipKind = L.rain ? 'rain' : L.snow ? 'snow' : 'clear';
      precip.visible = precipKind !== 'clear';
      precip.material.size = precipKind === 'rain' ? 0.02 : 0.045;
    },
    setFade(f) { fade = f; post.uniforms.uFade.value = f; },
    setEffects(on) { common.uWind.value = on ? 1 : 0; },
    setPhotos(images) {
      photoGroup.clear();
      images.slice(0, slots.length).forEach((img, i) => {
        const s = slots[i];
        const g = new THREE.Group();
        g.position.copy(s);
        g.rotation.y = -Math.PI / 2;
        g.rotation.z = (((i * 37) % 7) - 3) * 0.015;
        const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), frameMat);
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        const pm = new THREE.MeshBasicMaterial({ map: tex });
        pm.color = photoTint;
        const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), pm);
        photo.position.set(0, 0.015, 0.001);
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.045, 0.012), new THREE.MeshBasicMaterial({ color: 0xc9935a }));
        clip.position.set(0, 0.125, 0.006);
        g.add(frame, photo, clip);
        photoGroup.add(g);
      });
    },
    // Turn to face the photo wall and make the newest photo pop.
    focusWall(index) {
      const s = slots[Math.max(0, index)] || slots[0];
      const spot = clampSpot(0.2, s ? s.z : 0.75);
      view.tx = spot.x; view.tz = spot.z;
      view.tyaw = -Math.PI / 2 + (s ? Math.atan2(s.z - spot.z, 1.93 - spot.x) * -1 : 0);
      view.tpitch = s ? Math.atan2(s.y - EYE, 1.93 - spot.x) * 0.8 : 0.05;
      const g = photoGroup.children[index];
      if (g) pop = { g, t: 0 };
    },
    lookAt(yaw, pitch = -0.04, x = view.tx, z = view.tz) { // used by tests
      Object.assign(view, { yaw, tyaw: yaw, pitch, tpitch: pitch, x, tx: x, z, tz: z });
    },
    enterPose() {
      view.x = view.tx = 0.1; view.z = view.tz = 1.25; view.yaw = view.tyaw = 0; view.pitch = view.tpitch = -0.04;
    },
    // Pointer input. Returns 'window' or 'door' when tapped.
    pointerDown(e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
      if (pointers.size === 1) gesture = { moved: 0 };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        gesture = { pinch: Math.hypot(a.x - b.x, a.y - b.y), moved: 99 };
      }
    },
    pointerMove(e) {
      const p = pointers.get(e.pointerId);
      if (!p || !gesture) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 1) {
        gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
        view.tyaw += dx * 0.0055;
        view.tpitch = Math.max(-0.9, Math.min(0.7, view.tpitch + dy * 0.0045));
      } else if (pointers.size === 2 && gesture.pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        room.step((d - gesture.pinch) * 0.006);
        gesture.pinch = d;
      }
    },
    pointerUp(e) {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (!p || !gesture) return null;
      const tap = gesture.moved < 8 && pointers.size === 0;
      if (pointers.size === 0) gesture = null;
      if (!tap) return null;
      const ndc = new THREE.Vector2((e.clientX / size.w) * 2 - 1, -(e.clientY / size.h) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = staticMesh ? ray.intersectObject(staticMesh, false)[0] : null;
      const winC = marks.window_center, doorC = marks.door_center;
      // The window is open, so a tap through it hits nothing in the room.
      if (!hit) {
        const dir = ray.ray.direction;
        if (dir.z < 0) return 'window';
        return null;
      }
      if (winC && hit.point.distanceTo(winC) < 0.85) return 'window';
      if (doorC && Math.abs(hit.point.z - doorC.z) < 0.15 && Math.abs(hit.point.x - doorC.x) < 0.5 && hit.point.y < 2.1) return 'door';
      if (hit.point.y < 0.08) {
        const s = clampSpot(hit.point.x, hit.point.z);
        view.tx = s.x; view.tz = s.z;
      }
      return null;
    },
    wheel(e) { room.step(-e.deltaY * 0.002); },
    step(amount) {
      const fx = -Math.sin(view.tyaw), fz = -Math.cos(view.tyaw);
      const s = clampSpot(view.tx + fx * amount, view.tz + fz * amount);
      view.tx = s.x; view.tz = s.z;
    },
    render(dt, elapsed) {
      common.uTime.value = elapsed;
      const k = Math.min(1, dt * 5);
      view.x += (view.tx - view.x) * Math.min(1, dt * 2.5);
      view.z += (view.tz - view.z) * Math.min(1, dt * 2.5);
      view.yaw += (view.tyaw - view.yaw) * k;
      view.pitch += (view.tpitch - view.pitch) * k;
      const bob = Math.sin(elapsed * 0.6) * 0.004;
      camera.position.set(view.x, EYE + bob, view.z);
      const cp = Math.cos(view.pitch);
      camera.lookAt(view.x - Math.sin(view.yaw) * cp, EYE + bob + Math.sin(view.pitch), view.z - Math.cos(view.yaw) * cp);

      if (precip.visible) {
        const a = precipGeo.attributes.position.array;
        const speed = precipKind === 'rain' ? 7 : 0.6;
        for (let i = 0; i < N; i++) {
          a[i * 3 + 1] -= speed * dt;
          if (precipKind === 'snow') a[i * 3] += Math.sin(elapsed + i) * 0.2 * dt;
          if (a[i * 3 + 1] < -1.1) a[i * 3 + 1] = 4;
        }
        precipGeo.attributes.position.needsUpdate = true;
      }
      if (pop) {
        pop.t = Math.min(1, pop.t + dt * 1.5);
        const e2 = 1 - Math.pow(1 - pop.t, 3);
        pop.g.scale.setScalar(0.2 + 0.8 * e2 + Math.sin(pop.t * Math.PI) * 0.15);
        if (pop.t >= 1) pop = null;
      }

      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
  };
  return room;
}
