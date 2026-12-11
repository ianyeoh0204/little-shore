// The world: composes renderer, sky/light, terrain, water, hut, room, props, plants, weather and controls.
// main.js drives it with time/weather and the app UI; later stages deepen the modules behind this API.
import * as THREE from 'three';
import { createRenderer, resizeRenderer } from './renderer.js';
import { createSky } from './sky.js';
import { createTerrain } from './terrain.js';
import { createWater } from './water.js';
import { createCollision } from './collision.js';
import { createHut } from './hut.js';
import { createRoom } from './room.js';
import { createProps } from './props.js';
import { createVegetation } from './vegetation.js';
import { createMeadow } from './meadow.js';
import { createNightLights } from './nightlights.js';
import { createMist } from './mist.js';
import { createWeather } from './weather.js';
import { createControls } from './controls.js';
import { createStroll } from './stroll.js';
import { createPost } from './post.js';
import { createClouds } from './clouds.js';
import { createDecorations } from './decorations.js';
import { createSeaLife } from './sealife.js';
import { createLife } from './life.js';
import { createTrees } from './trees.js';
import { TOON, toonify, toonifyTree, outdoorLights, outdoorLightsTree } from './toon.js';
import { getMaterials } from './materials.js';
import { createRoomEnvironment } from './roomenv.js';
import { interiorMaterials } from './materials.js';
import { QUALITY, onQualityChange } from './quality.js';
import { START, HUT, PIER } from './layout.js';
import { smoothstep, lerp } from './noise.js';

export function createWorld(canvas) {
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 9000);

  // Uniforms shared by several shaders (same objects, so one update reaches all).
  const shared = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uWindDir: { value: new THREE.Vector2(0.85, 0.53) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uWaterAbsorb: { value: new THREE.Vector3(0.42, 0.06, 0.045) },
    uScatterShallow: { value: new THREE.Color(0.02, 0.2, 0.22) },
    uScatterDeep: { value: new THREE.Color(0.004, 0.03, 0.08) },
    uCaustic: { value: 1 },
    uWet: { value: 0 },
    uMoss: { value: 1 },
    uFoot: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
  };

  const sky = createSky({ renderer, scene });
  const terrain = createTerrain(shared);
  terrain.mesh.renderOrder = 1; // after the hut/room/props, so hidden terrain fragments are depth-rejected
  scene.add(terrain.mesh);
  const water = createWater(shared, terrain);
  scene.add(water.mesh);
  const getWaterHeight = water.getWaterHeight;
  water.setParams({ envGain: 0.78 }); // a little less sky reflection: more of the lagoon's own colour

  const collision = createCollision(terrain.heightAt);
  const hut = createHut(collision);
  scene.add(hut.group);
  const room = createRoom(collision, shared);
  scene.add(room.group);
  const props = createProps(shared, collision, terrain.heightAt, getWaterHeight);
  scene.add(props.group);
  { // footprints in the sand: down the steps, across the beach, to the pier (props.js has placed the pier by now)
    const doorX = HUT.x + (HUT.door.x0 + HUT.door.x1) / 2, porchEdge = HUT.z + HUT.d / 2 + HUT.wall + HUT.porchDepth;
    const f = shared.uFoot.value;
    f[0].set(doorX, porchEdge + 0.7); f[1].set(doorX + 0.3, porchEdge + 2.6); f[2].set(PIER.x - 2.0, PIER.z0 - 2.2); f[3].set(PIER.x - 0.2, PIER.z0 + 0.2);
  }
  const veg = createVegetation(shared, collision, terrain.heightAt);
  scene.add(veg.group);
  const meadow = createMeadow(shared, terrain.heightAt, { avoidRocks: collision.circles.filter((c) => c.r > 0.35).map((c) => ({ x: c.x, z: c.z, r: c.r + 0.1 })) });
  scene.add(meadow.group);
  const trees = createTrees({ shared, collision, heightAt: terrain.heightAt, palms: veg.palms });
  scene.add(trees.group);
  const decorations = createDecorations({ shared, collision, heightAt: terrain.heightAt, getWaterHeight, palms: veg.palms });
  scene.add(decorations.group);
  const sealife = createSeaLife({ shared, heightAt: terrain.heightAt, reefAt: terrain.reefAt, getWaterHeight, obstacles: collision.circles.filter((c) => c.r > 0.3) });
  scene.add(sealife.group);
  const life = createLife({ shared, heightAt: terrain.heightAt, bushSpots: veg.bushSpots });
  scene.add(life.group);
  const weather = createWeather({ ...hut.interior, minX: hut.interior.minX - 1.2, maxX: hut.interior.maxX + 1.2, minZ: hut.interior.minZ - 1.0, maxZ: hut.interior.maxZ + HUT.porchDepth + 0.6, top: hut.ridgeY + 0.5 });
  scene.add(weather.group);

  // Porch lantern light (the lantern itself, festoon bulbs, path lanterns, sea lanterns and fireflies are in nightlights.js)
  const lanternLight = new THREE.PointLight(0xffa860, 0, 9, 2);
  lanternLight.position.copy(hut.porchLampPos).add(new THREE.Vector3(0, -0.05, 0.05));
  scene.add(lanternLight);
  // (first in the scene, so it is point light #0, and one room lamp #1: outdoor materials only evaluate those
  // two — toon.js outdoorLights)
  scene.attach(room.spillLight);
  for (const l of [room.spillLight, lanternLight]) { scene.children.splice(scene.children.indexOf(l), 1); scene.children.unshift(l); }
  const nightLights = createNightLights({ hut, heightAt: terrain.heightAt, getWaterHeight, collision, bushSpots: veg.bushSpots });
  scene.add(nightLights.group);
  const mist = createMist();
  scene.add(mist.group);
  const clouds = createClouds();
  scene.add(clouds.mesh);

  // Soft anime-style cel ramp + sun rim light on the outdoor materials (the interior keeps its own light).
  {
    const HM = getMaterials();
    for (const k of ['siding', 'trim', 'deck', 'post', 'thatch', 'shutter', 'rope']) toonify(HM[k]);
    toonify(terrain.mesh.material, { ramp: 0.7, rim: 0 });
    toonifyTree(veg.group);
    toonifyTree(meadow.group, { ramp: 0.8, rim: 0.7 });
    toonifyTree(props.group);
    toonifyTree(nightLights.group);
    // outdoor materials skip the room's lamps and window area light (materials shared with the hut/room excluded)
    const keep = new Set([...Object.values(HM), ...interiorMaterials]);
    outdoorLights(terrain.mesh.material);
    for (const g of [veg.group, meadow.group, trees.group, decorations.group, sealife.group, life.group, props.group, nightLights.group]) outdoorLightsTree(g, keep);
  }
  const controls = createControls({
    camera, canvas, collision, getWaterHeight,
    raycastTargets: () => [hut.group, room.group, props.pier],
  });
  const stroll = createStroll(controls, canvas);
  const lookAtYaw = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));
  controls.teleport(START.x, undefined, START.z, lookAtYaw(START.x, START.z, START.lookX, START.lookZ), START.pitch);

  const post = createPost(renderer, scene, camera);

  // Interior materials get a warm room environment instead of the sky (walls don't occlude IBL).
  const roomEnv = createRoomEnvironment(renderer);
  for (const m of interiorMaterials) { m.envMap = roomEnv.day; m.envMapIntensity = 1; }
  let roomEnvIsNight = false;
  const sunInfo = { dir: new THREE.Vector3(), color: new THREE.Color(), intensity: 0 };
  const G = post.grade.uniforms;
  const tmpV = new THREE.Vector3();
  const pickRay = new THREE.Raycaster(), pickNdc = new THREE.Vector2();

  onQualityChange(() => {
    post.build();
    sky.setQuality();
    water.setDetail();
    room.setLampShadow(QUALITY.lampShadow);
    room.setAreaLight(QUALITY.areaLight);
  });

  const startInside = (() => { const I = hut.interior; return START.x > I.minX && START.x < I.maxX && START.z > I.minZ && START.z < I.maxZ; })();
  const status = { inside: startInside, insideBlend: startInside ? 1 : 0, sunAlt: 0, lampOn: false, dpr: 1 };
  const listeners = { inside: new Set() };
  let dprCap = 2;

  function resize(cap = dprCap) {
    dprCap = cap;
    resizeRenderer(renderer, camera, cap);
    status.dpr = renderer.getPixelRatio();
    post.build();
  }
  resize();

  const skyColor = new THREE.Color();
  const SAND_BOUNCE = new THREE.Color(1.25, 0.95, 0.68);

  // Colour grade per time of day, weather and inside/outside: warm highlights; turquoise-leaning
  // shadows outside, honey/amber inside; saturated noon, golden evenings, warm safe nights.
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const GRADES = {
    day: { sat: 1.24, contrast: 0.2, balance: v3(1.02, 1.0, 0.97), hi: v3(1.04, 1.0, 0.94), lo: v3(0.94, 1.03, 1.07), vig: 0.22 },
    golden: { sat: 1.26, contrast: 0.2, balance: v3(1.08, 0.99, 0.88), hi: v3(1.06, 0.99, 0.9), lo: v3(0.95, 1.0, 1.06), vig: 0.26 },
    night: { sat: 1.08, contrast: 0.14, balance: v3(0.98, 0.99, 1.04), hi: v3(1.08, 1.0, 0.88), lo: v3(0.94, 1.0, 1.1), vig: 0.3 },
    inside: { sat: 1.2, contrast: 0.16, balance: v3(1.05, 1.0, 0.93), hi: v3(1.04, 1.0, 0.94), lo: v3(1.07, 1.0, 0.9), vig: 0.2 },
    insideGolden: { sat: 1.24, contrast: 0.18, balance: v3(1.12, 0.99, 0.84), hi: v3(1.07, 0.99, 0.88), lo: v3(1.08, 0.99, 0.9), vig: 0.24 },
    insideNight: { sat: 1.15, contrast: 0.14, balance: v3(1.06, 0.99, 0.9), hi: v3(1.06, 1.0, 0.9), lo: v3(1.04, 0.98, 0.96), vig: 0.28 },
  };
  const gTmp = { sat: 0, contrast: 0, balance: v3(), hi: v3(), lo: v3(), vig: 0 };
  function mixGrade(out, a, b, t) {
    out.sat = lerp(a.sat, b.sat, t); out.contrast = lerp(a.contrast, b.contrast, t); out.vig = lerp(a.vig, b.vig, t);
    out.balance.copy(a.balance).lerp(b.balance, t); out.hi.copy(a.hi).lerp(b.hi, t); out.lo.copy(a.lo).lerp(b.lo, t);
    return out;
  }
  const gOut = { sat: 0, contrast: 0, balance: v3(), hi: v3(), lo: v3(), vig: 0 };
  const gIn = { sat: 0, contrast: 0, balance: v3(), hi: v3(), lo: v3(), vig: 0 };
  function grade(S, look, insideBlend) {
    const alt = S.sunDir.y;
    const golden = smoothstep(0.35, 0.08, alt) * smoothstep(-0.1, 0.02, alt);
    const night = 1 - S.dayLevel;
    mixGrade(gOut, GRADES.day, GRADES.golden, golden);
    mixGrade(gOut, gOut, GRADES.night, night);
    mixGrade(gIn, GRADES.inside, GRADES.insideGolden, golden);
    mixGrade(gIn, gIn, GRADES.insideNight, night);
    mixGrade(gTmp, gOut, gIn, insideBlend);
    const wet = look.cloud;
    G.uSat.value = gTmp.sat * lerp(1, 0.88, wet);
    G.uContrast.value = gTmp.contrast * lerp(1, 0.7, wet);
    G.uBalance.value.copy(gTmp.balance);
    G.uHighTint.value.copy(gTmp.hi);
    G.uShadowTint.value.copy(gTmp.lo);
    G.uVignette.value = gTmp.vig;
  }
  let lastInputs = null;

  // Month → album: a staged fold waits until you're inside and the photo board is in view (or force).
  let foldQ = null;
  const _wc = new THREE.Vector3(), _fwd = new THREE.Vector3();
  function photoWallInView() {
    room.photoWallCenter(_wc).sub(camera.position);
    const d = _wc.length();
    camera.getWorldDirection(_fwd);
    return d < 7 && _fwd.dot(_wc.normalize()) > Math.cos((34 * Math.PI) / 180);
  }
  function checkFold() {
    if (!foldQ || room.foldActive) return;
    if (foldQ.force || (foldQ.ready && status.inside && status.insideBlend > 0.9 && photoWallInView())) {
      const q = foldQ;
      foldQ = null;
      if (room.startFold(() => q.onDone?.())) q.onStart?.();
      else q.onDone?.();
    }
  }

  // inputs: { date, pos (skyPositions), look (lookFor), weather, forceEnv }
  function update(dt, t, inputs) {
    lastInputs = inputs;
    const { pos, look, weather: w } = inputs;
    shared.uTime.value = t;
    shared.uWind.value = look.wind * (inputs.motion === false ? 0 : 1);
    sky.update({ pos, look, weather: w, time: t, force: inputs.forceEnv });
    const S = sky.state;
    status.sunAlt = (S.sunAlt * 180) / Math.PI;
    water.setEnv(sky.envCube);

    // Light shared with shaders
    shared.uSunDir.value.copy(S.keyDir);
    shared.uSunColor.value.copy(sky.sunLight.color).multiplyScalar(sky.sunLight.intensity);
    const hz = S.horizon;
    const lum = 0.2126 * hz[0] + 0.7152 * hz[1] + 0.0722 * hz[2];
    // irradiance proxy for the water's scattered light (sun on the surface + sky)
    const E = sky.sunLight.intensity * Math.max(S.keyDir.y, 0) * 0.85 + lum * 2.2 + 0.004;
    shared.uScatterShallow.value.setRGB(0.004, 0.08, 0.096).multiplyScalar(E);
    shared.uScatterDeep.value.setRGB(0.0025, 0.014, 0.036).multiplyScalar(E);
    shared.uCaustic.value = 0.2 * S.sunStrength;
    shared.uWet.value += ((look.rain > 0.5 ? 1 : 0) - shared.uWet.value) * Math.min(1, dt * 0.3);
    // moon path on the sea (when the moon is up at night)
    water.uniforms.uMoonDir.value.copy(S.moonDir);
    water.uniforms.uMoonColor.value.setRGB(0.75, 0.82, 1.0).multiplyScalar(0.45 * sky.uniforms.uMoonVis.value * (1 - S.dayLevel) * (1 - 0.8 * look.cloud));
    water.setWeather({ waveScale: lerp(1, 1.6, look.cloud), wind: 0.8 + 0.25 * look.wind, specular: 1 - 0.85 * look.cloud });

    // Player, door, inside/outside
    stroll.update(dt);
    controls.update(dt);
    const p = controls.state;
    hut.door.update(dt, t, p.x, p.z);
    const I = hut.interior;
    const inside = p.x > I.minX && p.x < I.maxX && p.z > I.minZ && p.z < I.maxZ && p.feet > hut.floorY - 0.3;
    if (inside !== status.inside) {
      status.inside = inside;
      for (const fn of listeners.inside) fn(inside);
    }
    status.insideBlend += ((inside ? 1 : 0) - status.insideBlend) * Math.min(1, dt * 1.5);
    // a slightly wider view indoors
    const fov = lerp(60, 66, status.insideBlend);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

    // Room light: lamps in the evening/night or dark weather; daylight through the openings; sun bounce.
    status.lampOn = S.sunAlt < (7 * Math.PI) / 180 || look.cloud > 0.8; // on in the golden hour (sun below ~7°), and on rainy days
    skyColor.setRGB(hz[0], hz[1], hz[2]).multiplyScalar(1 / Math.max(lum, 1e-4));
    skyColor.lerp(SAND_BOUNCE, 0.35); // light coming in low through a window is partly bounced off warm sand
    const skyLevel = lum * 3.2 + S.sunStrength * Math.max(S.sunDir.y, 0) * 0.6;
    const nearHut = Math.hypot(p.x - HUT.x, p.z - HUT.z) < 40;
    sunInfo.dir.copy(S.sunDir);
    sunInfo.color.copy(S.sunColor);
    sunInfo.intensity = S.sunDir.y > -0.02 ? sky.sunLight.intensity : 0;
    room.update(dt, t, { skyColor, skyLevel, sun: sunInfo, lampOn: status.lampOn, doorOpen: hut.door.openness, wind: look.wind, near: nearHut, date: inputs.date, viewPx: renderer.domElement.height, fov: camera.fov });
    const night = 1 - S.dayLevel;
    lanternLight.intensity = (5 * night + 0.5) * room.lampLevel;
    nightLights.update(t, { lamps: room.lampLevel, night, rain: look.rain, windowLight: room.lampLevel, inside: status.insideBlend, cam: camera, viewPx: renderer.domElement.height, fov: camera.fov });

    // Warm room environment: daylight fill by day (sky + sun coming in), lamp glow at night.
    const sunIn = sunInfo.intensity * Math.max(smoothstep(0, 0.25, S.sunDir.z), 0.55 * smoothstep(0, 0.25, -S.sunDir.x)) * Math.max(S.sunDir.y, 0.1);
    const dayFill = lum * 0.7 + sunIn * 0.06;
    const lampFill = 0.32 * room.lampLevel;
    const wantNight = dayFill < lampFill;
    if (wantNight !== roomEnvIsNight) {
      roomEnvIsNight = wantNight;
      for (const m of interiorMaterials) m.envMap = wantNight ? roomEnv.night : roomEnv.day;
    }
    const envI = wantNight ? lampFill + dayFill * 0.5 : dayFill + lampFill * 0.5;
    for (const m of interiorMaterials) m.envMapIntensity = envI;

    checkFold();
    props.update(t);
    sealife.update(t, dt, p, S.dayLevel, { inside: status.insideBlend, camera });
    life.update(t, dt, p, S.dayLevel, look.rain);
    decorations.update(t, { lamps: room.lampLevel, player: tmpV.set(p.x, p.feet, p.z), viewPx: renderer.domElement.height, fov: camera.fov });
    meadow.update(night, p);
    weather.update(dt, t, camera.position, look, Math.min(1.2, lum * 1.4 + 0.02), renderer.getPixelRatio());

    // Exposure: eyes adapt a little indoors (the room carries its own warm fill)
    // (at night the room is lamp-lit, so indoors uses a fixed, lower exposure: pools of warm light)
    const indoorBoost = lerp(1.15, 1.25, smoothstep(0.1, 0.7, S.dayLevel));
    const indoorExposure = lerp(0.85, S.exposure * indoorBoost, smoothstep(0.15, 0.6, S.dayLevel));
    renderer.toneMappingExposure = lerp(S.exposure, indoorExposure, status.insideBlend);
    grade(S, look, status.insideBlend);
    // softer, wider glow in the evening; the night sky lifted when seen from the lamp-lit room
    G.uBloom.value = lerp(0.08, 0.15, smoothstep(0.2, 0.9, night));
    G.uGrain.value = QUALITY.level === 'low' ? 0.02 : 0.035;
    sky.uniforms.uViewBoost.value = lerp(1, renderer.toneMappingExposure > 1e-3 ? Math.min(2.2, S.exposure / renderer.toneMappingExposure) : 1, night * status.insideBlend);
    sky.follow(camera, new THREE.Vector3(p.x, p.feet, p.z), renderer.toneMappingExposure);
    mist.update(t, camera.position, sky.fog.color, 0.8 + 0.4 * look.cloud);
    clouds.update(t, S, look, w, camera);
    // rim light: warm sun on silhouettes by day (strongest at golden hour), faint moonlight at night
    TOON.uRimDir.value.copy(S.keyDir);
    {
      const goldenK = smoothstep(0.4, 0.05, S.sunDir.y) * S.dayLevel;
      TOON.uRimColor.value.copy(sky.sunLight.color).multiplyScalar(sky.sunLight.intensity * lerp(0.07, 0.2, goldenK) * (1 - 0.6 * look.cloud));
    }
  }

  // Pre-compile both light setups (area lights on/off) so walking up to the hut doesn't hitch.
  function precompile() {
    // compile against the HDR target so programs match what render() uses
    renderer.setRenderTarget(post.sceneRT);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
  }

  function render() {
    renderer.info.reset();
    post.render(shared.uTime.value);
  }

  return {
    renderer, scene, camera, shared, post, sky, clouds, decorations, sealife, life, terrain, water, collision, hut, room, props, veg, meadow, weather, controls, stroll,
    status,
    update, render, resize, precompile,
    getGroundHeight: collision.groundHeight,
    getWaterHeight,
    setPhotos: (imgs) => room.setPhotos(imgs),
    // albums: newest first [{ key, name, year, cover }]
    setAlbums: (albums) => room.setAlbums(albums),
    // the album under a screen point (client px), within reach, or null
    pickAlbum(cx, cy) {
      pickNdc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
      pickRay.setFromCamera(pickNdc, camera);
      return room.pickAlbum(pickRay.ray);
    },
    hoverAlbum: (key) => room.hoverAlbum(key),
    // Fold a month into its album: the board shows `images` (that month), the album `key` is already in the
    // shelf list (setAlbums) but waits hidden; it plays once you're inside looking at the board (`ready` is
    // set when the app is entered), or right away with force. onStart/onDone: callbacks.
    queueFold({ key, images, onStart, onDone, force = false }) {
      room.stageFold(images, key);
      foldQ = { key, onStart, onDone, force, ready: false };
    },
    set foldReady(v) { if (foldQ) foldQ.ready = v; },
    playFoldNow() { if (foldQ) foldQ.force = true; },
    get foldPending() { return !!foldQ || room.foldActive; },
    get foldActive() { return room.foldActive; },
    // finish now (a tap or key skips it); a staged-but-unplayed fold is dropped with its end state shown
    // (drop: a staged fold that hasn't started is just taken down, without its onDone)
    skipFold({ drop = false } = {}) {
      if (room.foldActive) { room.skipFold(); return; }
      if (foldQ) { const q = foldQ; foldQ = null; room.skipFold(); if (!drop) q.onDone?.(); }
    },
    onInsideChange(fn) { listeners.inside.add(fn); },
    get lastInputs() { return lastInputs; },
  };
}
