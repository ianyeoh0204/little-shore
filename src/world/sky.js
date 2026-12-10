// Sky, sun, moon, stars, clouds and the image-based lighting built from them.
// The sky is three's Preetham `Sky` shader with extra layers (clouds, overcast, stars, moon, sea-toned
// lower hemisphere). A sky-only copy (no sun disc or stars) is rendered into a cube map that feeds both the
// PMREM environment (lighting/reflections on standard materials) and the water's reflection lookup.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLSL_NOISE, smoothstep, lerp } from './noise.js';
import { QUALITY } from './quality.js';

// SunCalc: azimuth from south, positive toward west. World: +X east, +Z south.
export function dirFromAzAlt(az, alt, out = new THREE.Vector3()) {
  return out.set(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)).normalize();
}

const EXTRA_UNIFORMS = () => ({
  uEnvPass: { value: 0 },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uCloud: { value: 0.2 },
  uOvercast: { value: 0 },
  uCloudLit: { value: new THREE.Color(1, 1, 1) },
  uOvercastColor: { value: new THREE.Color(0.5, 0.52, 0.55) },
  uGroundTone: { value: new THREE.Color(0.05, 0.08, 0.1) },
  uNightSky: { value: new THREE.Color(0.011, 0.021, 0.056) }, // deep blue, never black
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonVis: { value: 0 },
  uWindDir: { value: new THREE.Vector2(1, 0.3) },
  uWarm: { value: 0 },
  uViewBoost: { value: 1 }, // the visible sky is lifted when you look out from the (darker-exposed) lamp-lit room
  uStylize: { value: 0.85 }, // anime-style vivid gradient (keeps Preetham's brightness, repaints its hue)
});

function patchFragment(src) {
  const head = /* glsl */ `
uniform float uEnvPass, uTime, uNight, uCloud, uOvercast, uMoonVis, uWarm, uViewBoost, uStylize;
uniform vec3 uCloudLit, uOvercastColor, uGroundTone, uNightSky, uMoonDir;
uniform vec2 uWindDir;
${GLSL_NOISE}
float lsHash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;
  src = src.replace('void main() {', head + '\nvoid main() {');
  // Sun disc: hidden in the environment pass (avoids fireflies / double-counted sun) and behind overcast.
  src = src.replace(
    'L0 += ( vSunE * 19000.0 * Fex ) * sundisk;',
    'L0 += ( vSunE * 19000.0 * Fex ) * sundisk * ( 1.0 - uEnvPass ) * ( 1.0 - uOvercast );',
  );
  src = src.replace(
    'gl_FragColor = vec4( retColor, 1.0 );',
    /* glsl */ `
vec3 col = retColor;
float up = direction.y;
// golden hour: warm the low sky, strongest toward the sun
{
  float toSun = max(dot(normalize(direction.xz + 1e-5), normalize(vSunDirection.xz + 1e-5)), 0.0);
  float band = exp(-max(up, 0.0) * 4.0);
  float w = uWarm * band * (0.35 + 0.65 * pow(toSun, 2.0));
  col *= mix(vec3(1.0), vec3(1.45, 0.88, 0.52), w);
}
// anime-style vivid sky: Preetham sets the brightness; a clean painted gradient sets the hue
{
  float L0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float u = clamp(up, 0.0, 1.0);
  vec3 dayG = mix(vec3(0.6, 0.88, 1.0), vec3(0.2, 0.5, 1.0), smoothstep(0.0, 0.4, u));
  dayG = mix(dayG, vec3(0.07, 0.26, 0.95), smoothstep(0.35, 1.0, u));
  float toSunG = max(dot(normalize(direction.xz + 1e-5), normalize(vSunDirection.xz + 1e-5)), 0.0);
  vec3 gold = mix(vec3(1.0, 0.5, 0.58), vec3(1.0, 0.64, 0.36), pow(toSunG, 2.0));
  gold = mix(gold, vec3(0.7, 0.52, 0.9), smoothstep(0.04, 0.3, u));
  gold = mix(gold, vec3(0.2, 0.3, 0.85), smoothstep(0.3, 0.85, u));
  vec3 sty = mix(dayG, gold, clamp(uWarm * 1.3, 0.0, 1.0));
  vec3 styN = sty * (L0 / max(dot(sty, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
  col = mix(col, styN, uStylize * (1.0 - uNight) * (1.0 - uOvercast) * (uEnvPass > 0.5 ? 0.55 : 1.0) * smoothstep(-0.02, 0.02, up));
}
// night: replace the grey Preetham night with a deep blue gradient (never pure black)
// a deep-blue night that stays a little luminous (teal-blue toward the horizon), never black
vec3 nightCol = mix(uNightSky * vec3(1.5, 2.3, 2.4), uNightSky * 0.4, pow(clamp(up, 0.0, 1.0), 0.45));
col = mix(col, nightCol, uNight * 0.92);
float horizonLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
// stars and a soft milky-way band (not in the environment map)
if (uEnvPass < 0.5 && uNight > 0.02 && up > 0.0) {
  float clear = uNight * (1.0 - uOvercast) * smoothstep(0.0, 0.04, up);
  // milky way: a great circle tilted across the southern sky, mottled with dust lanes
  vec3 mwN = normalize(vec3(-0.91, 0.36, -0.2)); // the band rises from the south-south-west horizon
  float band = exp(-pow(dot(direction, mwN) / 0.12, 2.0));
  vec2 mwp = vec2(direction.x + direction.y * 0.7, direction.z - direction.y * 0.5);
  float dust = lsFbm(mwp * 5.0 + 3.0);
  float clumps = smoothstep(0.35, 0.8, lsFbm(mwp * 11.0 + 9.0));
  // a faint, mottled river of light (fades toward the horizon so it never reads as a beam)
  float glow = band * dust * dust * (0.35 + 0.65 * clumps) * smoothstep(0.02, 0.35, up);
  col += vec3(0.022, 0.024, 0.036) * glow * clear;
  col += vec3(0.014, 0.01, 0.016) * band * band * clumps * clear;
  // two layers of stars: many faint ones (denser in the band) and a few bright, gently twinkling ones
  for (int L = 0; L < 2; L++) {
    float sc = L == 0 ? 300.0 : 150.0;
    float thr = L == 0 ? mix(0.992, 0.975, band) : 0.9955;
    vec3 d = direction * sc;
    vec3 c = floor(d);
    float h = lsHash13(c + float(L) * 17.0);
    if (h > thr) {
      vec3 o = vec3(lsHash13(c + 7.1), lsHash13(c + 3.7), lsHash13(c + 9.3)) - 0.5;
      float dist = length(fract(d) - 0.5 - o * 0.5);
      float tw = 0.7 + 0.3 * sin(uTime * (1.2 + h * 30.0) + h * 600.0);
      float k = (h - thr) / (1.0 - thr);
      float b = (1.0 - smoothstep(0.0, L == 0 ? 0.13 : 0.2, dist)) * (L == 0 ? 0.35 + 0.8 * k : 1.0 + 3.0 * k) * tw;
      vec3 tint = mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.88, 0.72), lsHash13(c + 5.5));
      col += tint * b * 1.1 * clear;
    }
  }
}
// moon disc and glow
float md = dot(direction, uMoonDir);
col += vec3(0.75, 0.82, 1.0) * pow(max(md, 0.0), 600.0) * 0.06 * uMoonVis * (1.0 - uOvercast);
col += vec3(0.95, 0.95, 0.9) * smoothstep(0.999935, 0.99996, md) * 2.2 * uMoonVis * (1.0 - uEnvPass) * (1.0 - uOvercast);
// clouds (a thin layer projected on a dome)
if (up > 0.0 && uCloud > 0.01) {
  vec2 p = direction.xz / (up + 0.1) * 0.7 + uWindDir * uTime * 0.004;
  float n = lsFbm(p * 1.3) + 0.25 * lsNoise(p * 7.0);
  float t = mix(0.86, 0.36, uCloud);
  float dens = smoothstep(t, t + 0.22, n) * smoothstep(0.0, 0.14, up);
  float sunSide = pow(max(dot(direction, vSunDirection), 0.0), 4.0);
  vec3 cc = uCloudLit * mix(1.0, 0.62, smoothstep(t + 0.1, t + 0.45, n)) * (1.0 + sunSide * 0.6);
  col = mix(col, cc, dens * 0.92);
}
// overcast veil
col = mix(col, uOvercastColor * (0.8 + 0.3 * clamp(up, 0.0, 1.0)), uOvercast);
// the visible sky a touch deeper and more saturated (not the lighting capture)
if (uEnvPass < 0.5) {
  float sl = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(sl), col, 1.3), 0.0) * mix(0.9, 0.82, clamp(up * 2.0, 0.0, 1.0)) * uViewBoost;
}
// below the horizon: the sea (lighting from below is dim and blue-green)
col = mix(col, uGroundTone, 1.0 - smoothstep(-0.08, -0.005, up));
gl_FragColor = vec4( col, 1.0 );
`,
  );
  return src;
}

export function createSky({ renderer, scene }) {
  const base = Sky.SkyShader;
  const shared = THREE.UniformsUtils.clone(base.uniforms);
  Object.assign(shared, EXTRA_UNIFORMS());
  const frag = patchFragment(base.fragmentShader);
  const makeMat = (envPass) => new THREE.ShaderMaterial({
    name: envPass ? 'SkyEnv' : 'Sky',
    uniforms: { ...shared, uEnvPass: { value: envPass ? 1 : 0 } },
    vertexShader: base.vertexShader,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), makeMat(false));
  sky.scale.setScalar(4000);
  sky.frustumCulled = false;
  sky.renderOrder = 50; // last among opaques: only shaded where nothing else covers it
  scene.add(sky);

  // Sky-only scene for environment/reflection capture.
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), makeMat(true));
  envSky.scale.setScalar(100);
  envSky.frustumCulled = false;
  envScene.add(envSky);

  let cubeRT = null, cubeCam = null;
  function makeCube() {
    cubeRT?.dispose();
    cubeRT = new THREE.WebGLCubeRenderTarget(QUALITY.envSize, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    if (cubeCam) envScene.remove(cubeCam);
    cubeCam = new THREE.CubeCamera(0.5, 500, cubeRT);
    envScene.add(cubeCam);
  }
  makeCube();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  // Horizon colour readback (linear HDR) for fog/haze and cloud lighting.
  const hzRT = new THREE.WebGLRenderTarget(16, 4, { type: THREE.FloatType, depthBuffer: false });
  const hzCam = new THREE.PerspectiveCamera(8, 4, 0.5, 500);
  const hzBuf = new Float32Array(16 * 4 * 4);
  const horizon = [0.5, 0.6, 0.7];

  // Lights
  const sunLight = new THREE.DirectionalLight(0xffffff, 3);
  sunLight.castShadow = true;
  const sh = sunLight.shadow;
  sh.bias = -0.0003;
  sh.normalBias = 0.025;
  sh.radius = 2.5;
  scene.add(sunLight, sunLight.target);
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0xd8c8a8, 0.3);
  scene.add(hemi);
  function applyShadowQuality() {
    sh.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
    const e = QUALITY.shadowExtent;
    Object.assign(sh.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 140 });
    sh.camera.updateProjectionMatrix();
    if (sh.map) { sh.map.dispose(); sh.map = null; }
  }
  applyShadowQuality();

  const state = {
    sunDir: new THREE.Vector3(0, 1, 0),
    moonDir: new THREE.Vector3(0, 1, 0),
    keyDir: new THREE.Vector3(0, 1, 0),
    sunAlt: 0,
    dayLevel: 1,       // 0 night … 1 full day (drives exposure, lamp, etc.)
    sunStrength: 1,    // direct sun intensity scale after clouds (0..1)
    cloud: 0,
    night: 0,
    exposure: 0.6,
    horizon,
    sunColor: new THREE.Color(),
    lastEnv: null,
  };

  function readHorizon() {
    const prevTarget = renderer.getRenderTarget();
    const acc = [0, 0, 0];
    let n = 0;
    hzCam.position.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      hzCam.lookAt(Math.cos(a), 0.06, Math.sin(a));
      renderer.setRenderTarget(hzRT);
      renderer.render(envScene, hzCam);
      try {
        renderer.readRenderTargetPixels(hzRT, 0, 0, 16, 4, hzBuf);
        for (let i = 0; i < 64; i++) { acc[0] += hzBuf[i * 4]; acc[1] += hzBuf[i * 4 + 1]; acc[2] += hzBuf[i * 4 + 2]; n++; }
      } catch { /* readback unsupported: keep previous */ }
    }
    renderer.setRenderTarget(prevTarget);
    if (n && acc.every(Number.isFinite)) for (let i = 0; i < 3; i++) horizon[i] = acc[i] / n;
  }

  function refreshEnv() {
    const u = shared;
    // Two passes: first read the clear horizon so clouds/overcast can be lit from it, then capture.
    readHorizon();
    const hl = horizon;
    const lum = 0.2126 * hl[0] + 0.7152 * hl[1] + 0.0722 * hl[2];
    const sc = state.sunColor;
    const warm = state.dayLevel;
    u.uCloudLit.value.setRGB(
      hl[0] * 0.55 + lum * 0.75 + sc.r * 0.08 * warm,
      hl[1] * 0.55 + lum * 0.75 + sc.g * 0.08 * warm,
      hl[2] * 0.55 + lum * 0.75 + sc.b * 0.08 * warm,
    );
    u.uOvercastColor.value.setRGB(lum * 0.74, lum * 0.84, lum * 1.0);
    u.uGroundTone.value.setRGB(hl[0] * 0.16, hl[1] * 0.26, hl[2] * 0.32);
    cubeCam.update(renderer, envScene);
    envRT?.dispose();
    envRT = pmrem.fromCubemap(cubeRT.texture);
    scene.environment = envRT.texture;
    readHorizon(); // final horizon including overcast, for the fog colour
  }

  const fog = new THREE.FogExp2(0x9fb8d0, 0.00042);
  scene.fog = fog;

  // look: lookFor() result; pos: positions from skyPositions(); force: refresh env now.
  function update({ pos, look, weather, time, force = false }) {
    const u = shared;
    dirFromAzAlt(pos.sun.azimuth, pos.sun.altitude, state.sunDir);
    dirFromAzAlt(pos.moon.azimuth, pos.moon.altitude, state.moonDir);
    const sinA = state.sunDir.y;
    state.sunAlt = pos.sun.altitude;
    state.cloud = look.cloud;
    state.night = look.night;
    u.sunPosition.value.copy(state.sunDir);
    u.uMoonDir.value.copy(state.moonDir);
    u.uTime.value = time;
    u.uNight.value = look.night;
    const cloudBase = weather === 'clear' ? 0.28 : look.cloud;
    u.uCloud.value = cloudBase;
    u.uOvercast.value = smoothstep(0.45, 0.95, look.cloud) * 0.82;
    // golden hour: a hazier, redder atmosphere near the horizon
    const low = 1 - smoothstep(0.0, 0.32, Math.abs(sinA));
    u.turbidity.value = lerp(2.2, 7.5, low) + 5 * look.cloud;
    u.rayleigh.value = lerp(1.2, 2.6, low) + 0.8 * look.cloud;
    u.mieCoefficient.value = lerp(0.004, 0.009, low);
    u.mieDirectionalG.value = lerp(0.8, 0.86, low);
    u.uWarm.value = smoothstep(0.3, 0.02, sinA) * smoothstep(-0.12, 0.0, sinA) * (1 - 0.7 * look.cloud);
    const moonUp = smoothstep(-0.03, 0.08, state.moonDir.y);
    u.uMoonVis.value = moonUp * (0.35 + 0.65 * pos.moonFraction) * smoothstep(0.1, -0.05, sinA);

    // Sun: colour shifts warm near the horizon; clouds take most of it away.
    const sunUp = smoothstep(-0.015, 0.1, sinA);
    const high = smoothstep(0.03, 0.5, sinA);
    state.sunColor.setRGB(1.0, lerp(0.52, 0.94, high), lerp(0.26, 0.86, high));
    state.sunStrength = sunUp * (1 - 0.82 * look.cloud);
    state.dayLevel = smoothstep(-0.12, 0.12, sinA);
    const sunI = 7.0 * state.sunStrength;
    const moonI = 0.13 * moonUp * (0.3 + 0.7 * pos.moonFraction) * (1 - 0.7 * look.cloud) * (1 - state.dayLevel);
    if (sinA > -0.02 || moonUp < 0.01) {
      state.keyDir.copy(sinA > -0.02 ? state.sunDir : new THREE.Vector3(0.3, 0.8, 0.5).normalize());
      sunLight.color.copy(sinA > -0.02 ? state.sunColor : new THREE.Color(0.55, 0.65, 1.0));
      sunLight.intensity = sinA > -0.02 ? sunI : 0.09 * (1 - look.cloud * 0.6);
    } else {
      state.keyDir.copy(state.moonDir);
      sunLight.color.setRGB(0.55, 0.66, 1.0);
      sunLight.intensity = Math.max(moonI, 0.08);
    }
    // Hemisphere: modest; most ambient comes from the environment map.
    const lum = Math.max(1e-4, 0.2126 * horizon[0] + 0.7152 * horizon[1] + 0.0722 * horizon[2]);
    // Fill: the sky, warmed a little by sunlit sand and haze; warm sand bounce from below.
    hemi.color.setRGB(horizon[0] / lum, horizon[1] / lum, horizon[2] / lum).lerp(state.sunColor, 0.35 * state.dayLevel).multiplyScalar(0.9);
    hemi.groundColor.setRGB(0.95, 0.74, 0.5);
    hemi.intensity = lerp(0.06, 0.42, state.dayLevel) * (1 - 0.3 * look.cloud);
    // Exposure by sun height: bright, saturated noon; a lifted golden hour; readable, deep-blue nights.
    let ex = lerp(1.6, 0.62, smoothstep(-0.2, 0.0, sinA));
    ex = lerp(ex, 0.42, smoothstep(0.0, 0.1, sinA));
    ex = lerp(ex, 0.35, smoothstep(0.1, 0.42, sinA));
    state.exposure = ex * lerp(1, 1.3, look.cloud);

    // Environment refresh when the sun moved ~1°, or weather/quality changed.
    const key = `${weather}`;
    const last = state.lastEnv;
    const moved = !last || last.dir.angleTo(state.sunDir) > 0.017 || Math.abs(last.night - look.night) > 0.03;
    if (force || moved || last.key !== key) {
      refreshEnv();
      state.lastEnv = { dir: state.sunDir.clone(), night: look.night, key };
    }
  }

  // Keep the sky centred on the camera; aim the sun shadow box at the player (texel-snapped).
  const _tmp = new THREE.Vector3();
  const _lightSpace = new THREE.Matrix4();
  function follow(camera, focus, exposure) {
    sky.position.copy(camera.position);
    shared.uTime.value = shared.uTime.value; // time set in update()
    const e = QUALITY.shadowExtent;
    const texel = (2 * e) / QUALITY.shadowMapSize;
    // Snap the focus point in light space so shadow edges do not shimmer as you walk.
    const look = _tmp.copy(state.keyDir).negate();
    _lightSpace.lookAt(new THREE.Vector3(), look, new THREE.Vector3(0, 1, 0));
    const inv = _lightSpace.clone().invert();
    const p = focus.clone().applyMatrix4(inv);
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(_lightSpace);
    sunLight.target.position.copy(p);
    sunLight.position.copy(p).addScaledVector(state.keyDir, 60);
    sunLight.target.updateMatrixWorld();
    // Fog mixes in linear HDR (the scene renders into an HDR target, post.js tone-maps), so its colour
    // is the linear horizon radiance, nudged blue.
    const hl = 0.2126 * horizon[0] + 0.7152 * horizon[1] + 0.0722 * horizon[2];
    fog.color.setRGB(horizon[0] * 0.94, horizon[1] * 0.99, horizon[2] * 1.08);
    fog.color.setRGB(hl + (fog.color.r - hl) * 1.3, hl + (fog.color.g - hl) * 1.3, hl + (fog.color.b - hl) * 1.3).multiplyScalar(0.88);
    fog.density = lerp(0.0009, 0.0014, state.cloud);
  }

  return {
    mesh: sky,
    uniforms: shared,
    sunLight,
    hemi,
    fog,
    state,
    update,
    follow,
    refreshEnv,
    get envCube() { return cubeRT.texture; },
    setQuality() { applyShadowQuality(); makeCube(); refreshEnv(); },
  };
}
