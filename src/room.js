// Inside: your room. Sea and sky moving through the window, curtain in the breeze,
// swaying plants, shifting sunlight, the lamp at night, and your photos on the wall.
import * as THREE from 'three';
import { COMMON, MAP_UV, baseUniforms, makePlace, paintingTexture, maskTexture, readPixels, blur } from './glsl.js';

export const ROOM = { w: 864, h: 1536 };

// Hand-placed regions on the painting, in image pixels (origin top-left).
const R = {
  window: [300, 140, 612, 680], // the open window (tap to go outside)
  glass: [240, 140, 612, 680], // window area including behind the curtain
  horizonY: 442,
  curtain: [140, 85, 400, 695],
  plantL: [150, 0, 295, 410],
  plantR: [580, 0, 735, 320],
  lamp: { x: 818, y: 630 },
  // Photo wall slots, over the painted polaroids. Filled in this order (most visible on a phone first).
  slots: [
    [745, 150, 792, 258], [742, 268, 790, 372], [722, 390, 785, 510], [800, 218, 855, 325],
    [797, 333, 855, 438], [790, 448, 850, 558], [800, 92, 855, 210], [708, 322, 738, 388],
  ],
};
export const SLOT_COUNT = R.slots.length;

// R = sea seen through the window, G = sky through the window, B = the window as a whole.
function buildMask(image) {
  const W = 432, H = 768, px = readPixels(image, W, H);
  const sx = ROOM.w / W, sy = ROOM.h / H;
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const sea = new Float32Array(W * H), sky = new Float32Array(W * H), win = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, ix = x * sx, iy = y * sy;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      if (!inBox(ix, iy, R.glass)) continue;
      const k = y * W + x;
      win[k] = 1;
      const green = g > r + 12 && g > b - 5;
      if (iy > R.horizonY && b > r + 18 && !green) sea[k] = 1;
      if (iy <= R.horizonY && ix > 385 && !green && (b > r + 10 || (r > 200 && g > 200 && b > 200))) sky[k] = 1;
    }
  }
  return maskTexture([blur(sea, W, H, 2), blur(sky, W, H, 2), blur(win, W, H, 6)], W, H);
}

const box = (b) => `vec4(${b.map((n) => n.toFixed(1)).join(', ')})`;

const frag = /* glsl */ `
${COMMON}
uniform vec3 uInGrade, uInLift;
uniform vec4 uHLRect;
uniform float uHL;
const vec2 PX = vec2(${ROOM.w}.0, ${ROOM.h}.0);
const vec4 CURTAIN = ${box(R.curtain)};
const vec4 PLANT_L = ${box(R.plantL)};
const vec4 PLANT_R = ${box(R.plantR)};
const vec2 LAMP = vec2(${R.lamp.x}.0, ${R.lamp.y}.0);

vec2 toPx(vec2 p) { return vec2(p.x, 1.0 - p.y) * PX; }
vec2 toUv(vec2 ip) { return vec2(ip.x / PX.x, 1.0 - ip.y / PX.y); }
// Position inside a box (0..1, top-down) and a soft weight that fades at the edges.
vec3 inBox(vec2 ip, vec4 b, float edge) {
  vec2 c = (ip - b.xy) / (b.zw - b.xy);
  float w = smoothstep(0.0, edge, c.x) * smoothstep(1.0, 1.0 - edge, c.x) * smoothstep(1.0, 1.0 - edge, c.y) * step(0.0, c.y);
  return vec3(c, w);
}
float glowPx(vec2 ip, vec2 c, float r) { vec2 d = (ip - c) / r; return exp(-dot(d, d)); }

void main() {
  ${MAP_UV}
  float t = uTime, fx = uEffects;

  // Depth: the view through the window moves less than the room.
  vec2 puv = uv + uParallax * (0.5 - texture2D(uMask, uv).b) * vec2(0.014, 0.009) * fx;
  vec2 ip = toPx(puv);

  // Curtain breathing in the breeze: still at the rod, free at the hem.
  vec3 cb = inBox(ip, CURTAIN, 0.14);
  float cw = cb.z * pow(clamp(cb.y, 0.0, 1.0), 1.3);
  float breeze = sin(t * 0.8 + cb.y * 3.0) * 0.6 + sin(t * 1.7 + cb.y * 7.0 + cb.x * 4.0) * 0.4;
  ip += vec2(breeze * 10.0, sin(t * 1.1 + cb.x * 5.0) * 2.5) * cw * uWind * fx;

  // Hanging plants swing gently.
  vec3 pl = inBox(ip, PLANT_L, 0.2);
  ip.x += sin(t * 0.7) * 4.0 * pl.z * pow(clamp(pl.y, 0.0, 1.0), 1.5) * uWind * fx;
  vec3 pr = inBox(ip, PLANT_R, 0.2);
  ip.x += sin(t * 0.6 + 2.0) * 4.0 * pr.z * pow(clamp(pr.y, 0.0, 1.0), 1.5) * uWind * fx;

  puv = toUv(ip);
  vec4 m = texture2D(uMask, puv);
  float sea = m.r, sky = m.g, win = m.b;

  // Sea shimmer and drifting clouds through the window.
  vec2 q = puv * vec2(1.0, 1.0 / uImgAspect) * 40.0;
  puv += (vec2(noise(q + vec2(t * 0.8, 0.0)), noise(q + vec2(3.1, t * 0.7))) - 0.5) * 0.0016 * sea * fx;
  puv.x += sin(t * 0.05) * 0.006 * sky * fx;

  vec3 base = texture2D(uMap, puv).rgb;
  vec3 col = base;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float day = (1.0 - uNight) * (1.0 - uCloud * 0.75);

  vec2 gc = floor(puv * vec2(320.0, 320.0 / uImgAspect));
  col += step(0.97, hash(gc + floor(t * 2.2 + hash(gc) * 7.0))) * smoothstep(0.65, 0.9, lum) * sea * day * 0.8 * fx;

  // Sunlight through leaves shifting on the walls and floor.
  float dapple = noise(ip / 85.0 + vec2(t * 0.12, t * 0.07)) - 0.5;
  col *= 1.0 + dapple * 0.14 * smoothstep(0.55, 0.85, lum) * (1.0 - win) * day * fx;

  // The room and the view outside are lit differently.
  vec3 inside = gradeWith(col, uInGrade, uInLift, uSat);
  vec3 outside = gradeWith(col, uGrade, uLift, uSat);
  col = mix(inside, outside, win);

  // Night sky with stars in the window.
  vec2 sc = floor(puv * vec2(260.0, 260.0 / uImgAspect));
  float star = step(0.99, hash(sc)) * (0.55 + 0.45 * sin(t * 2.0 + hash(sc + 4.0) * 30.0)) * (1.0 - uCloud);
  col = mix(col, vec3(0.025, 0.035, 0.1) + star, sky * uNight * 0.9);

  // The lamp: its own glow, and warm light on everything near it.
  float near = glowPx(ip, LAMP, 70.0), room = glowPx(ip, LAMP, 420.0);
  col += (vec3(1.0, 0.72, 0.38) * near * 0.9 + base * vec3(1.0, 0.62, 0.3) * room * 0.85) * uNight * (1.0 - win * 0.8);

  // A soft glow around a photo that was just added.
  vec4 hr = uHLRect;
  float inHL = step(hr.x, ip.x) * step(ip.x, hr.z) * step(hr.y, ip.y) * step(ip.y, hr.w);
  vec2 hc = (hr.xy + hr.zw) * 0.5;
  float ring = glowPx(ip, hc, max(hr.z - hr.x, hr.w - hr.y) * 0.9);
  col += vec3(1.0, 0.85, 0.55) * (ring * 0.35 + inHL * 0.12) * uHL;

  // Weather only through the window.
  vec2 sp = gl_FragCoord.xy / uRes.y;
  if (uRain > 0.0) col = mix(col, vec3(0.8, 0.86, 1.0), rainAt(sp, t) * 0.35 * uRain * win);
  if (uSnow > 0.0) col = mix(col, vec3(1.0), snowAt(sp, t) * 0.9 * uSnow * win);

  gl_FragColor = vec4(mix(col, FADE_COL, uFade), 1.0);
  #include <colorspace_fragment>
}`;

// Draw the room painting with the user's photos pinned over the wall slots.
function compose(image, photos) {
  const c = document.createElement('canvas');
  c.width = ROOM.w; c.height = ROOM.h;
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0, ROOM.w, ROOM.h);
  photos.slice(0, SLOT_COUNT).forEach((photo, i) => {
    const [x0, y0, x1, y1] = R.slots[i];
    const w = x1 - x0, h = y1 - y0;
    g.save();
    g.shadowColor = 'rgba(60, 40, 20, 0.35)';
    g.shadowBlur = 5;
    g.shadowOffsetX = 2;
    g.shadowOffsetY = 3;
    g.fillStyle = '#fbf6ea';
    g.fillRect(x0, y0, w, h);
    g.restore();
    const pad = Math.max(3, w * 0.09);
    const ph = h - pad * 2 - h * 0.12;
    g.drawImage(photo, x0 + pad, y0 + pad, w - pad * 2, ph); // squeezed a little, like the wall's angle
    g.fillStyle = 'rgba(240, 215, 160, 0.85)'; // a piece of tape
    g.fillRect(x0 + w * 0.3, y0 - 4, w * 0.4, 9);
  });
  return c;
}

export function createInside(renderer, image) {
  const map = paintingTexture(compose(image, []));
  const uniforms = {
    ...baseUniforms(map, buildMask(image), ROOM),
    uInGrade: { value: new THREE.Vector3(1, 1, 1) },
    uInLift: { value: new THREE.Vector3(0, 0, 0) },
    uHLRect: { value: new THREE.Vector4(-1, -1, -1, -1) },
    uHL: { value: 0 },
  };
  const place = makePlace(renderer, { uniforms, fragmentShader: frag, size: ROOM });
  place.window = { x: ((R.window[0] + R.window[2]) / 2) / ROOM.w, y: 1 - ((R.window[1] + R.window[3]) / 2) / ROOM.h };
  place.isWindow = (p) => p.x >= R.window[0] && p.x <= R.window[2] && p.y >= R.window[1] && p.y <= R.window[3];
  place.setPhotos = (photos) => {
    map.image = compose(image, photos);
    map.needsUpdate = true;
  };
  place.highlight = (index) => {
    const s = R.slots[index];
    if (!s) return;
    uniforms.uHLRect.value.set(s[0], s[1], s[2], s[3]);
    uniforms.uHL.value = 1;
  };
  return place;
}
