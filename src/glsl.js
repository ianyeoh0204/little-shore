// Shader pieces shared by the outside and inside scenes.
import * as THREE from 'three';

export const COMMON = /* glsl */ `
uniform sampler2D uMap, uMask;
uniform float uTime, uNight, uRain, uSnow, uCloud, uWind, uSat, uImgAspect, uScreenAspect, uEffects, uZoom, uFade;
uniform vec2 uScale, uOffset, uParallax, uRes, uZoomC;
uniform vec3 uGrade, uLift;
varying vec2 vUv;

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
const vec3 FADE_COL = vec3(0.035, 0.028, 0.025);
`;

// Screen → painting mapping, zoom for walking in/out, and the blurred backdrop for wide screens.
// Declares: vec2 uv. Returns early with the backdrop when outside the painting.
export const MAP_UV = /* glsl */ `
  vec2 uv = (vUv - 0.5) * uScale + 0.5 + uOffset;
  uv = uZoomC + (uv - uZoomC) / uZoom;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    vec2 buv = vec2(vUv.x, 0.5 + (vUv.y - 0.5) * uImgAspect / uScreenAspect);
    vec3 b = gradeWith(texture2D(uMap, buv, 6.0).rgb, uGrade, uLift, uSat) * 0.7;
    gl_FragColor = vec4(mix(b, FADE_COL, uFade), 1.0);
    #include <colorspace_fragment>
    return;
  }
`;

export function baseUniforms(map, mask, size) {
  return {
    uMap: { value: map },
    uMask: { value: mask },
    uTime: { value: 0 },
    uNight: { value: 0 },
    uRain: { value: 0 },
    uSnow: { value: 0 },
    uCloud: { value: 0 },
    uWind: { value: 1 },
    uSat: { value: 1 },
    uEffects: { value: 1 },
    uZoom: { value: 1 },
    uFade: { value: 0 },
    uZoomC: { value: new THREE.Vector2(0.5, 0.5) },
    uImgAspect: { value: size.w / size.h },
    uScreenAspect: { value: 1 },
    uScale: { value: new THREE.Vector2(1, 1) },
    uOffset: { value: new THREE.Vector2(0, 0) },
    uParallax: { value: new THREE.Vector2(0, 0) },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrade: { value: new THREE.Vector3(1, 1, 1) },
    uLift: { value: new THREE.Vector3(0, 0, 0) },
  };
}

// Full-screen painted place: fit, pan, tap mapping and rendering. Same for outside and inside.
export function makePlace(renderer, { uniforms, fragmentShader, size }) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);

  const ZOOM = 1.04; // a little extra so parallax never shows an edge
  let pan = 0;
  const place = {
    uniforms,
    maxPan: 0,
    resize(w, h, pr) {
      const A = w / h, a = size.w / size.h;
      uniforms.uScreenAspect.value = A;
      uniforms.uScale.value.set(A / a / ZOOM, 1 / ZOOM);
      uniforms.uRes.value.set(w * pr, h * pr);
      place.maxPan = Math.max(0, (1 - uniforms.uScale.value.x) / 2);
      place.setPan(pan);
    },
    setPan(p) {
      pan = Math.max(-place.maxPan, Math.min(place.maxPan, p));
      uniforms.uOffset.value.x = pan;
    },
    get pan() { return pan; },
    // Screen point (CSS px) → painting pixel (origin top-left).
    toImage(x, y, w, h) {
      const s = uniforms.uScale.value, o = uniforms.uOffset.value;
      const ux = (x / w - 0.5) * s.x + 0.5 + o.x;
      const uy = (1 - y / h - 0.5) * s.y + 0.5 + o.y;
      return { x: ux * size.w, y: (1 - uy) * size.h };
    },
    render() { renderer.render(scene, camera); },
  };
  return place;
}

export function paintingTexture(source) {
  const map = new THREE.Texture(source);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Pack float masks (0..1, rows top-down) into a texture (rows bottom-up).
export function maskTexture(channels, W, H) {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const fy = H - 1 - y;
    for (let x = 0; x < W; x++) {
      const s = y * W + x, d = (fy * W + x) * 4;
      for (let c = 0; c < 3; c++) data[d + c] = channels[c] ? channels[c][s] * 255 : 0;
      data[d + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function readPixels(image, W, H) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H).data;
}

export function blur(src, W, H, r) {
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
