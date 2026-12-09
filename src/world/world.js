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
import { createWeather } from './weather.js';
import { createControls } from './controls.js';
import { QUALITY, onQualityChange } from './quality.js';
import { START, HUT } from './layout.js';
import { smoothstep, lerp } from './noise.js';

export function createWorld(canvas) {
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.6;
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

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
  };

  const sky = createSky({ renderer, scene });
  const terrain = createTerrain(shared);
  scene.add(terrain.mesh);
  const water = createWater(shared, terrain);
  scene.add(water.mesh);
  const getWaterHeight = water.getWaterHeight;

  const collision = createCollision(terrain.heightAt);
  const hut = createHut(collision);
  scene.add(hut.group);
  const room = createRoom(collision, shared);
  scene.add(room.group);
  const props = createProps(shared, collision, terrain.heightAt, getWaterHeight);
  scene.add(props.group);
  const veg = createVegetation(shared, collision, terrain.heightAt);
  scene.add(veg.group);
  const weather = createWeather({ ...hut.interior, minX: hut.interior.minX - 1.2, maxX: hut.interior.maxX + 1.2, minZ: hut.interior.minZ - 1.0, maxZ: hut.interior.maxZ + HUT.porchDepth + 0.6, top: hut.ceilingY + 1.8 });
  scene.add(weather.group);

  // Porch lantern (warm at night)
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0x2c2620, emissive: new THREE.Color(1, 0.6, 0.28), emissiveIntensity: 0, roughness: 0.6 });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 10), lanternMat);
  lantern.position.copy(hut.porchLampPos);
  const lanternLight = new THREE.PointLight(0xffa860, 0, 7, 2);
  lanternLight.position.copy(hut.porchLampPos).add(new THREE.Vector3(0, -0.05, 0.05));
  scene.add(lantern, lanternLight);

  const controls = createControls({
    camera, canvas, collision, getWaterHeight,
    raycastTargets: () => [hut.group, room.group, props.pier],
  });
  const lookAtYaw = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));
  controls.teleport(START.x, undefined, START.z, lookAtYaw(START.x, START.z, START.lookX, START.lookZ), START.pitch);

  onQualityChange(() => {
    sky.setQuality();
    water.setDetail();
    room.setLampShadow(QUALITY.lampShadow);
  });

  const status = { inside: false, insideBlend: 0, sunAlt: 0, lampOn: false, dpr: 1 };
  const listeners = { inside: new Set() };
  let dprCap = 2;

  function resize(cap = dprCap) {
    dprCap = cap;
    resizeRenderer(renderer, camera, cap);
    status.dpr = renderer.getPixelRatio();
  }
  resize();

  const skyColor = new THREE.Color();
  let lastInputs = null;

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
    shared.uScatterShallow.value.setRGB(0.006, 0.068, 0.095).multiplyScalar(E);
    shared.uScatterDeep.value.setRGB(0.0025, 0.014, 0.036).multiplyScalar(E);
    shared.uCaustic.value = 0.2 * S.sunStrength;
    shared.uWet.value += ((look.rain > 0.5 ? 1 : 0) - shared.uWet.value) * Math.min(1, dt * 0.3);
    water.setWeather({ waveScale: lerp(1, 1.6, look.cloud), wind: 0.8 + 0.25 * look.wind, specular: 1 - 0.85 * look.cloud });

    // Player, door, inside/outside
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

    // Room light: lamp in the evening/night or dark weather; daylight through the openings
    status.lampOn = S.dayLevel < 0.45 || (look.cloud > 0.8 && S.dayLevel < 0.7);
    skyColor.setRGB(hz[0], hz[1], hz[2]).multiplyScalar(1 / Math.max(lum, 1e-4));
    const skyLevel = lum * 3.2 + S.sunStrength * Math.max(S.sunDir.y, 0) * 0.6;
    const nearHut = Math.hypot(p.x - HUT.x, p.z - HUT.z) < 9;
    room.update(dt, t, { skyColor, skyLevel, lampOn: status.lampOn, doorOpen: hut.door.openness, wind: look.wind, near: nearHut });
    const night = 1 - S.dayLevel;
    lanternMat.emissiveIntensity = status.lampOn ? 2.2 : 0;
    lanternLight.intensity = status.lampOn ? 1.3 * night + 0.2 : 0;

    props.update(t);
    weather.update(dt, t, camera.position, look, Math.min(1.2, lum * 1.4 + 0.02), renderer.getPixelRatio());

    // Exposure: eyes adapt indoors during the day
    const indoorBoost = lerp(1, 1.85, smoothstep(0.1, 0.7, S.dayLevel)) ;
    renderer.toneMappingExposure = S.exposure * lerp(1, indoorBoost, status.insideBlend);
    sky.follow(camera, new THREE.Vector3(p.x, p.feet, p.z), renderer.toneMappingExposure);
  }

  // Pre-compile both light setups (area lights on/off) so walking up to the hut doesn't hitch.
  function precompile() {
    for (const on of [true, false]) {
      room.areaLights.forEach((l) => (l.visible = on));
      renderer.compile(scene, camera);
    }
  }

  function render() {
    renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera, shared, sky, terrain, water, collision, hut, room, props, veg, weather, controls,
    status,
    update, render, resize, precompile,
    getGroundHeight: collision.groundHeight,
    getWaterHeight,
    setPhotos: (imgs) => room.setPhotos(imgs),
    onInsideChange(fn) { listeners.inside.add(fn); },
    get lastInputs() { return lastInputs; },
  };
}
