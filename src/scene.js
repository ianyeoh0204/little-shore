// Outside: the island painting brought to life in one shader.
// Water ripples and caustics, shore foam, glints, swaying palm, bobbing boat,
// drifting sky, day/night grading, lit windows, stars, rain and snow.
import { COMMON, MAP_UV, baseUniforms, makePlace, paintingTexture, maskTexture, readPixels, blur } from './glsl.js';

export const IMG = { w: 864, h: 1536 };

// Hand-placed regions on the painting, in image pixels (origin top-left).
const R = {
  horizonY: 140,
  hut: [185, 265, 530, 600], // never ripples
  boat: [665, 855, 820, 1010], // bobs instead of rippling
  door: [310, 430, 520, 600], // tap target to go inside
  doorC: { x: 420, y: 515 },
  palm: { x: 585, y: 265, rx: 150, ry: 135 },
  boatC: { x: 740, y: 932, rx: 90, ry: 85 },
  win1: { x: 255, y: 478 },
  win2: { x: 425, y: 505 },
};

// Water mask from the painting's colors: bluish pixels below the horizon are water.
// R = water (soft edge), G = land blurred wide (depth and shore foam).
function buildMask(image) {
  const W = 432, H = 768, px = readPixels(image, W, H);
  const sx = IMG.w / W, sy = IMG.h / H;
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const water = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, ix = x * sx, iy = y * sy;
      let w = iy > R.horizonY + 4 && px[i + 2] > px[i] + 18 ? 1 : 0;
      if (inBox(ix, iy, R.hut) || inBox(ix, iy, R.boat)) w = 0;
      water[y * W + x] = w;
    }
  }
  const soft = blur(water, W, H, 2);
  // Land for depth and foam: not the sky, and not the palm leaves hanging over the sea.
  const landSrc = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ix = x * sx, iy = y * sy;
      const dx = (ix - R.palm.x) / R.palm.rx, dy = (iy - R.palm.y) / R.palm.ry;
      const overSea = iy <= R.horizonY + 4 || dx * dx + dy * dy < 1;
      landSrc[y * W + x] = overSea ? 0 : 1 - soft[y * W + x];
    }
  }
  return maskTexture([soft, blur(landSrc, W, H, 12)], W, H);
}

const u = (x) => (x / IMG.w).toFixed(4);
const v = (y) => (1 - y / IMG.h).toFixed(4);

const frag = /* glsl */ `
${COMMON}
const float HORIZON = ${v(R.horizonY)};
const vec2 PALM_C = vec2(${u(R.palm.x)}, ${v(R.palm.y)});
const vec2 PALM_R = vec2(${u(R.palm.rx)}, ${(R.palm.ry / IMG.h).toFixed(4)});
const vec2 BOAT_C = vec2(${u(R.boatC.x)}, ${v(R.boatC.y)});
const vec2 BOAT_R = vec2(${u(R.boatC.rx)}, ${(R.boatC.ry / IMG.h).toFixed(4)});
const vec2 WIN1 = vec2(${u(R.win1.x)}, ${v(R.win1.y)});
const vec2 WIN2 = vec2(${u(R.win2.x)}, ${v(R.win2.y)});
const vec2 PX = vec2(${IMG.w}.0, ${IMG.h}.0);
float glow(vec2 p, vec2 c, float rpx) { vec2 d = (p - c) * PX / rpx; return exp(-dot(d, d)); }

void main() {
  ${MAP_UV}
  float t = uTime, fx = uEffects;

  // Depth: land shifts a little against the water as you drag.
  vec2 puv = uv + uParallax * (texture2D(uMask, uv).g - 0.5) * vec2(0.014, 0.009) * fx;
  vec4 m = texture2D(uMask, puv);
  float water = m.r, land = m.g;
  float sky = smoothstep(HORIZON - 0.004, HORIZON + 0.004, puv.y);

  puv.x += sin(t * 0.07 + puv.y * 9.0) * 0.004 * sky * fx;

  vec2 dp = (puv - PALM_C) / PALM_R;
  float pw = (1.0 - smoothstep(0.55, 1.0, length(dp))) * clamp(length(dp) * 1.4, 0.0, 1.0);
  float sway = sin(t * 1.1 + puv.x * 14.0) + 0.5 * sin(t * 2.3 + puv.y * 20.0);
  puv += vec2(0.0028, 0.0013) * sway * pw * uWind * fx;

  float bw = 1.0 - smoothstep(0.6, 1.0, length((puv - BOAT_C) / BOAT_R));
  puv += vec2(sin(t * 0.9 + 1.0) * 0.0008, sin(t * 1.2) * 0.0013) * bw * fx;

  vec2 q = puv * vec2(1.0, 1.0 / uImgAspect) * 16.0;
  vec2 wob = vec2(noise(q + vec2(t * 0.6, 0.0)), noise(q + vec2(5.2, t * 0.5))) - 0.5;
  puv += wob * 0.0035 * water * uWind * fx;

  vec3 col = texture2D(uMap, puv).rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float day = (1.0 - uNight) * (1.0 - uCloud * 0.75);

  float c = caustic(puv * vec2(1.0, 1.0 / uImgAspect) * 9.0, t * 0.6);
  col += c * 0.22 * water * smoothstep(0.3, 0.8, lum) * day * fx;

  float band = smoothstep(0.12, 0.4, land) * (1.0 - smoothstep(0.55, 0.85, land)) * water;
  float foam = smoothstep(0.7, 0.95, sin(land * 26.0 - t * 1.6) * 0.5 + 0.5) * band;
  col = mix(col, vec3(1.0), foam * 0.4 * fx);

  vec2 gc = floor(puv * vec2(260.0, 260.0 / uImgAspect));
  float blink = step(0.975, hash(gc + floor(t * 2.0 + hash(gc) * 7.0)));
  col += blink * smoothstep(0.72, 0.95, lum) * water * day * 0.9 * fx;

  vec2 rp = puv * vec2(40.0, 40.0 / uImgAspect);
  vec2 rc = floor(rp);
  float ph = fract(t * 0.7 + hash(rc));
  float rr = length(fract(rp) - 0.5 - (vec2(hash(rc + 1.3), hash(rc + 2.7)) - 0.5) * 0.5);
  col += (1.0 - smoothstep(0.0, 0.04, abs(rr - ph * 0.45))) * (1.0 - ph) * 0.25 * water * uRain;

  col = gradeWith(col, uGrade, uLift, uSat);

  vec3 nightSky = mix(vec3(0.03, 0.045, 0.12), vec3(0.008, 0.012, 0.04), smoothstep(HORIZON, 1.0, puv.y));
  vec2 sc = floor(puv * vec2(220.0, 220.0 / uImgAspect));
  float star = step(0.992, hash(sc)) * (0.55 + 0.45 * sin(t * 2.0 + hash(sc + 4.0) * 30.0)) * (1.0 - uCloud);
  col = mix(col, nightSky + star, sky * uNight * 0.92);

  float lit = glow(puv, WIN1, 45.0) * 0.6 + glow(puv, WIN2, 70.0) * 0.5 + (glow(puv, WIN1, 120.0) + glow(puv, WIN2, 160.0)) * 0.12;
  col += vec3(1.0, 0.6, 0.25) * lit * uNight;

  vec2 sp = gl_FragCoord.xy / uRes.y;
  if (uRain > 0.0) col = mix(col, vec3(0.8, 0.86, 1.0), rainAt(sp, t) * 0.32 * uRain);
  if (uSnow > 0.0) col = mix(col, vec3(1.0), snowAt(sp, t) * 0.9 * uSnow);

  gl_FragColor = vec4(mix(col, FADE_COL, uFade), 1.0);
  #include <colorspace_fragment>
}`;

export function createOutside(renderer, image) {
  const uniforms = baseUniforms(paintingTexture(image), buildMask(image), IMG);
  const place = makePlace(renderer, { uniforms, fragmentShader: frag, size: IMG });
  place.door = { x: R.doorC.x / IMG.w, y: 1 - R.doorC.y / IMG.h }; // zoom target when walking in
  place.isDoor = (p) => p.x >= R.door[0] && p.x <= R.door[2] && p.y >= R.door[1] && p.y <= R.door[3];
  return place;
}
