// The painted outside scene: one painting brought to life in a single shader.
// Water ripples and caustics, shore foam, glints, swaying palm, bobbing boat,
// drifting sky, day/night grading, lit windows, stars, rain and snow.
import * as THREE from 'three';

export const IMG = { w: 864, h: 1536 };

// Hand-placed regions on the painting, in image pixels (origin top-left).
const R = {
  horizonY: 140,
  hut: [185, 265, 530, 600], // x0, y0, x1, y1 — never ripples
  boat: [665, 855, 820, 1010], // bobs instead of rippling
  door: [310, 430, 520, 600], // tap target to go inside
  palm: { x: 585, y: 265, rx: 150, ry: 135 },
  boatC: { x: 740, y: 932, rx: 90, ry: 85 },
  win1: { x: 255, y: 478, r: 45 },
  win2: { x: 425, y: 505, r: 70 },
};

// Water mask built from the painting's colors: bluish pixels below the horizon are water.
// R = water (soft edge), G = land blurred wide (used for depth and shore foam).
function buildMask(image) {
  const W = 432, H = 768;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const sx = IMG.w / W, sy = IMG.h / H;
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

  const water = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const ix = x * sx, iy = y * sy;
      let w = iy > R.horizonY + 4 && px[i + 2] > px[i] + 18 ? 1 : 0;
      if (inBox(ix, iy, R.hut) || inBox(ix, iy, R.boat)) w = 0;
      water[y * W + x] = w;
    }
  }
  const soft = blur(water, W, H, 2);
  // "Land" for depth and shore foam: not the sky, and not the palm leaves hanging over the sea.
  const landSrc = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ix = x * sx, iy = y * sy;
      const dx = (ix - R.palm.x) / R.palm.rx, dy = (iy - R.palm.y) / R.palm.ry;
      const overSea = iy <= R.horizonY + 4 || dx * dx + dy * dy < 1;
      landSrc[y * W + x] = overSea ? 0 : 1 - soft[y * W + x];
    }
  }
  const land = blur(landSrc, W, H, 12);

  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const fy = H - 1 - y; // flip rows: textures start at the bottom
    for (let x = 0; x < W; x++) {
      const s = y * W + x, d = (fy * W + x) * 4;
      data[d] = soft[s] * 255;
      data[d + 1] = land[s] * 255;
      data[d + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function blur(src, W, H, r) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H), n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * W + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = acc / n;
      acc += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc / n;
      acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

const u = (x) => x / IMG.w;
const v = (y) => 1 - y / IMG.h;

const frag = /* glsl */ `
uniform sampler2D uMap, uMask;
uniform float uTime, uNight, uRain, uSnow, uCloud, uWind, uSat, uImgAspect, uScreenAspect, uEffects;
uniform vec2 uScale, uOffset, uParallax, uRes;
uniform vec3 uGrade, uLift;
varying vec2 vUv;

const float HORIZON = ${v(R.horizonY).toFixed(4)};
const vec2 PALM_C = vec2(${u(R.palm.x).toFixed(4)}, ${v(R.palm.y).toFixed(4)});
const vec2 PALM_R = vec2(${u(R.palm.rx).toFixed(4)}, ${(R.palm.ry / IMG.h).toFixed(4)});
const vec2 BOAT_C = vec2(${u(R.boatC.x).toFixed(4)}, ${v(R.boatC.y).toFixed(4)});
const vec2 BOAT_R = vec2(${u(R.boatC.rx).toFixed(4)}, ${(R.boatC.ry / IMG.h).toFixed(4)});
const vec2 WIN1 = vec2(${u(R.win1.x).toFixed(4)}, ${v(R.win1.y).toFixed(4)});
const vec2 WIN2 = vec2(${u(R.win2.x).toFixed(4)}, ${v(R.win2.y).toFixed(4)});
const vec2 PX = vec2(${IMG.w.toFixed(1)}, ${IMG.h.toFixed(1)});

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Web of thin bright lines, like sunlight focused through ripples onto the seabed.
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.3 + t * 0.8), cos(p.x * 1.1 - t * 0.7)) * 0.6;
  float a = sin(q.x * 2.0 + t) * sin(q.y * 2.0 - t * 0.9);
  vec2 r = p * 1.7 + vec2(cos(p.y * 0.9 - t * 0.6), sin(p.x * 1.2 + t * 0.5)) * 0.8;
  float b = sin(r.x * 2.3 - t * 1.1) * sin(r.y * 2.1 + t * 0.7);
  return pow(clamp(1.0 - abs(a + b) * 0.5, 0.0, 1.0), 10.0);
}
float glow(vec2 p, vec2 c, float rpx) { vec2 d = (p - c) * PX / rpx; return exp(-dot(d, d)); }

vec3 grade(vec3 col) {
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, uSat);
  return col * uGrade + uLift;
}

void main() {
  vec2 uv = (vUv - 0.5) * uScale + 0.5 + uOffset;

  // Wide screens: the painting sits in the middle over a soft blurred copy of itself.
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    vec2 buv = vec2(vUv.x, 0.5 + (vUv.y - 0.5) * uImgAspect / uScreenAspect);
    vec3 b = grade(texture2D(uMap, buv, 6.0).rgb) * 0.7;
    gl_FragColor = vec4(b, 1.0);
    #include <colorspace_fragment>
    return;
  }

  float t = uTime;
  float fx = uEffects;

  // Depth: land shifts a little against the water as you drag.
  vec2 puv = uv + uParallax * (texture2D(uMask, uv).g - 0.5) * vec2(0.014, 0.009) * fx;
  vec4 m = texture2D(uMask, puv);
  float water = m.r, land = m.g;
  float sky = smoothstep(HORIZON - 0.004, HORIZON + 0.004, puv.y);

  // Slow drift in the sky.
  puv.x += sin(t * 0.07 + puv.y * 9.0) * 0.004 * sky * fx;

  // Palm leaves sway; tips move more than the middle.
  vec2 dp = (puv - PALM_C) / PALM_R;
  float pw = (1.0 - smoothstep(0.55, 1.0, length(dp))) * clamp(length(dp) * 1.4, 0.0, 1.0);
  float sway = sin(t * 1.1 + puv.x * 14.0) + 0.5 * sin(t * 2.3 + puv.y * 20.0);
  puv += vec2(0.0028, 0.0013) * sway * pw * uWind * fx;

  // Boat bobs on the water.
  float bw = 1.0 - smoothstep(0.6, 1.0, length((puv - BOAT_C) / BOAT_R));
  puv += vec2(sin(t * 0.9 + 1.0) * 0.0008, sin(t * 1.2) * 0.0013) * bw * fx;

  // Clear water: the seabed wobbles as if seen through moving water.
  vec2 q = puv * vec2(1.0, 1.0 / uImgAspect) * 16.0;
  vec2 wob = vec2(noise(q + vec2(t * 0.6, 0.0)), noise(q + vec2(5.2, t * 0.5))) - 0.5;
  puv += wob * 0.0035 * water * uWind * fx;

  vec3 col = texture2D(uMap, puv).rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float day = (1.0 - uNight) * (1.0 - uCloud * 0.75);

  // Caustics on the bright, shallow seabed.
  float c = caustic(puv * vec2(1.0, 1.0 / uImgAspect) * 9.0, t * 0.6);
  col += c * 0.22 * water * smoothstep(0.3, 0.8, lum) * day * fx;

  // Foam lines rolling in along the shore.
  float band = smoothstep(0.12, 0.4, land) * (1.0 - smoothstep(0.55, 0.85, land)) * water;
  float foam = smoothstep(0.7, 0.95, sin(land * 26.0 - t * 1.6) * 0.5 + 0.5) * band;
  col = mix(col, vec3(1.0), foam * 0.4 * fx);

  // Glints that blink on the brightest water.
  vec2 gc = floor(puv * vec2(260.0, 260.0 / uImgAspect));
  float blink = step(0.975, hash(gc + floor(t * 2.0 + hash(gc) * 7.0)));
  col += blink * smoothstep(0.72, 0.95, lum) * water * day * 0.9 * fx;

  // Rain rings on the water.
  vec2 rp = puv * vec2(40.0, 40.0 / uImgAspect);
  vec2 rc = floor(rp);
  float ph = fract(t * 0.7 + hash(rc));
  float rr = length(fract(rp) - 0.5 - (vec2(hash(rc + 1.3), hash(rc + 2.7)) - 0.5) * 0.5);
  col += (1.0 - smoothstep(0.0, 0.04, abs(rr - ph * 0.45))) * (1.0 - ph) * 0.25 * water * uRain;

  col = grade(col);

  // Night sky with twinkling stars.
  vec3 nightSky = mix(vec3(0.03, 0.045, 0.12), vec3(0.008, 0.012, 0.04), smoothstep(HORIZON, 1.0, puv.y));
  vec2 sc = floor(puv * vec2(220.0, 220.0 / uImgAspect));
  float star = step(0.992, hash(sc)) * (0.55 + 0.45 * sin(t * 2.0 + hash(sc + 4.0) * 30.0)) * (1.0 - uCloud);
  col = mix(col, nightSky + star, sky * uNight * 0.92);

  // Warm light from the hut's windows at night.
  float lit = glow(puv, WIN1, 45.0) * 0.6 + glow(puv, WIN2, 70.0) * 0.5 + (glow(puv, WIN1, 120.0) + glow(puv, WIN2, 160.0)) * 0.12;
  col += vec3(1.0, 0.6, 0.25) * lit * uNight;

  // Rain streaks and snowflakes over the whole screen.
  vec2 sp = gl_FragCoord.xy / uRes.y;
  if (uRain > 0.0) {
    float rain = 0.0;
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      vec2 g = sp * vec2(70.0, 10.0) * (1.0 + k * 0.5);
      g.y += t * (9.0 + k * 4.0);
      g.x += g.y * 0.06;
      vec2 cl = floor(g), f = fract(g);
      rain += step(0.55, hash(cl + 3.1)) * (1.0 - smoothstep(0.0, 0.07, abs(f.x - hash(cl)))) * smoothstep(0.0, 0.4, f.y) * (1.0 - smoothstep(0.6, 1.0, f.y));
    }
    col = mix(col, vec3(0.8, 0.86, 1.0), min(rain, 1.0) * 0.32 * uRain);
  }
  if (uSnow > 0.0) {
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
    col = mix(col, vec3(1.0), min(snow, 1.0) * 0.9 * uSnow);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createPaintedScene(renderer, image) {
  const map = new THREE.Texture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const uniforms = {
    uMap: { value: map },
    uMask: { value: buildMask(image) },
    uTime: { value: 0 },
    uNight: { value: 0 },
    uRain: { value: 0 },
    uSnow: { value: 0 },
    uCloud: { value: 0 },
    uWind: { value: 1 },
    uSat: { value: 1 },
    uEffects: { value: 1 },
    uImgAspect: { value: IMG.w / IMG.h },
    uScreenAspect: { value: 1 },
    uScale: { value: new THREE.Vector2(1, 1) },
    uOffset: { value: new THREE.Vector2(0, 0) },
    uParallax: { value: new THREE.Vector2(0, 0) },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrade: { value: new THREE.Vector3(1, 1, 1) },
    uLift: { value: new THREE.Vector3(0, 0, 0) },
  };

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);

  const ZOOM = 1.04; // a little extra so parallax never shows an edge
  let pan = 0;

  const api = {
    uniforms,
    maxPan: 0,
    resize(w, h, pr) {
      const A = w / h, a = IMG.w / IMG.h;
      uniforms.uScreenAspect.value = A;
      uniforms.uScale.value.set(A / a / ZOOM, 1 / ZOOM);
      uniforms.uRes.value.set(w * pr, h * pr);
      api.maxPan = Math.max(0, (1 - uniforms.uScale.value.x) / 2);
      api.setPan(pan);
    },
    setPan(p) {
      pan = Math.max(-api.maxPan, Math.min(api.maxPan, p));
      uniforms.uOffset.value.x = pan;
    },
    get pan() { return pan; },
    // Screen point (CSS px) → painting pixel.
    toImage(x, y, w, h) {
      const s = uniforms.uScale.value, o = uniforms.uOffset.value;
      const ux = (x / w - 0.5) * s.x + 0.5 + o.x;
      const uy = (1 - y / h - 0.5) * s.y + 0.5 + o.y;
      return { x: ux * IMG.w, y: (1 - uy) * IMG.h };
    },
    isDoor(p) {
      const b = R.door;
      return p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3];
    },
    render() { renderer.render(scene, camera); },
  };
  return api;
}
