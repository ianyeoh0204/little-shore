// Phase 0 look-and-feel test: wires the island, sky, water, weather, sound, camera and the test panel together.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { lighting, outlineUniforms, setOutlines } from './toon.js';
import { buildWorld } from './world.js';
import { createWater } from './water.js';
import { createSky, skyShared } from './sky.js';
import { createWeather } from './weather.js';
import { Ambience } from './audio.js';
import { startCamera, stopCamera, grabFrame, fileToCanvas } from './capture.js';
import { comicFilter, samplePhoto } from './comic-filter.js';

const $ = (id) => document.getElementById(id);
const report = window.__report || console.error;

const settings = {
  dprCap: 1.5,
  fpsCap: 30,
  outlines: true,
  halftone: true,
  weatherFx: true,
  live: true,
  hour: new Date().getHours() + new Date().getMinutes() / 60,
  weather: 'clear',
};
const status = { camera: 'not tried yet', fps: 0, calls: 0, sky: { altDeg: 0, phase: '' } };

// --- Renderer, scene, camera ---
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.rotateSpeed = 0.6;
controls.minPolarAngle = 0.6;
controls.maxPolarAngle = 1.3;
controls.minAzimuthAngle = -0.35;
controls.maxAzimuthAngle = 1.55;
controls.minDistance = 11;
controls.maxDistance = 40;

const sky = createSky(scene);
const water = createWater(scene);
const world = buildWorld(scene, { photoTint: skyShared.photoTint });
const weather = createWeather(scene);
const ambience = new Ambience();

// --- Sizing ---
let cameraPlaced = false;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.dprCap));
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  camera.fov = aspect < 1 ? 48 : 32; // phones are tall: widen the view
  camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio();
  outlineUniforms.uResolution.value.set(w * pr, h * pr);
  outlineUniforms.uWidth.value = 1.5 * pr;
  lighting.uDotScale.value = 4.5 * pr;

  // Step back just enough for the whole island to fit, both across and up-down.
  const vf = THREE.MathUtils.degToRad(camera.fov);
  const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const dist = Math.max(19, 6.4 / Math.tan(hf / 2), 5.5 / Math.tan(vf / 2));
  if (!cameraPlaced) {
    const s = new THREE.Spherical(dist, 1.16, 0.62);
    camera.position.setFromSpherical(s).add(controls.target);
    cameraPlaced = true;
  } else {
    const off = camera.position.clone().sub(controls.target).setLength(dist);
    camera.position.copy(controls.target).add(off);
  }
  controls.update();
}
window.addEventListener('resize', resize);
resize();

// --- Time and weather ---
function currentDate() {
  if (settings.live) return new Date();
  const d = new Date();
  d.setHours(Math.floor(settings.hour), Math.round((settings.hour % 1) * 60), 0, 0);
  return d;
}
const fmtTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const WEATHER_LABEL = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow' };

function refreshSky() {
  const d = currentDate();
  status.sky = sky.update(d, settings.weather);
  world.setWeather(settings.weather);
  weather.setType(settings.weather);
  ambience.setWeather(settings.weather);
  $('clock').textContent = `${fmtTime(d)} · ${WEATHER_LABEL[settings.weather]}`;
  if (settings.live) {
    settings.hour = d.getHours() + d.getMinutes() / 60;
    $('hour').value = settings.hour;
  }
  $('hourOut').textContent = fmtTime(d);
}
refreshSky();
setInterval(() => settings.live && refreshSky(), 15000);

// --- Photos ---
world.addPhoto(samplePhoto(), { instant: true });
function addPhoto(sourceCanvas) {
  world.addPhoto(comicFilter(sourceCanvas));
}

// --- Intro and sound ---
$('enter').addEventListener('click', () => {
  try { ambience.start(); } catch (e) { report('sound: ' + e.message); }
  $('intro').classList.add('gone');
});
$('mute').addEventListener('click', () => {
  ambience.setMuted(!ambience.muted);
  $('mute').classList.toggle('off', ambience.muted);
});

// --- Prompt ---
const PROMPTS = ['Something you drank today', 'The sky right now', 'Anything in front of you', 'Something small', 'Something warm', 'Some light'];
let promptIdx = 0;
$('prompt').addEventListener('click', () => {
  promptIdx = (promptIdx + 1) % PROMPTS.length;
  $('prompt').textContent = PROMPTS[promptIdx];
});

// --- Camera ---
const video = $('video');
function closeCapture() {
  stopCamera(video);
  $('captureView').hidden = true;
}
$('snap').addEventListener('click', async () => {
  $('captureView').hidden = false;
  $('capMsg').textContent = PROMPTS[promptIdx];
  $('capFallback').hidden = true;
  try {
    await startCamera(video);
    status.camera = 'live camera on';
  } catch (e) {
    status.camera = `live camera FAILED: ${e.name || ''} ${e.message}`;
    $('capMsg').textContent = `The camera didn't start: ${e.message}`;
    $('capFallback').hidden = false;
  }
});
$('shutter').addEventListener('click', () => {
  if (!video.videoWidth) return;
  const frame = grabFrame(video);
  closeCapture();
  addPhoto(frame);
  status.camera = 'live camera: photo taken ✓';
});
$('capCancel').addEventListener('click', () => {
  closeCapture();
  if (status.camera === 'live camera on') status.camera = 'live camera: cancelled';
});
const openPicker = () => $('fileFallback').click();
$('capFallback').addEventListener('click', openPicker);
$('tryFile').addEventListener('click', openPicker);
$('fileFallback').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const c = await fileToCanvas(f);
    closeCapture();
    addPhoto(c);
    status.camera = 'photo picker: photo added ✓';
  } catch (err) {
    report(err.message);
  }
});

// --- Test panel ---
$('hour').addEventListener('input', (e) => {
  settings.hour = parseFloat(e.target.value);
  settings.live = false;
  $('live').checked = false;
  refreshSky();
});
$('live').addEventListener('change', (e) => { settings.live = e.target.checked; refreshSky(); });
$('weather').addEventListener('change', (e) => { settings.weather = e.target.value; refreshSky(); });
$('tOutline').addEventListener('change', (e) => setOutlines(e.target.checked));
$('tHalftone').addEventListener('change', (e) => (lighting.uHalftone.value = e.target.checked ? 1 : 0));
$('tWeather').addEventListener('change', (e) => weather.setEnabled(e.target.checked));
$('res').addEventListener('change', (e) => { settings.dprCap = parseFloat(e.target.value); resize(); });
$('fps').addEventListener('change', (e) => (settings.fpsCap = parseInt(e.target.value, 10)));

const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function updateReadout() {
  const pr = renderer.getPixelRatio();
  $('readout').textContent = [
    `fps ${status.fps} (cap ${settings.fpsCap})`,
    `res ${pr.toFixed(2)}× · ${canvas.width}×${canvas.height}`,
    `draw calls ${status.calls}`,
    `home screen app: ${standalone() ? 'yes' : 'no'}`,
    `camera: ${status.camera}`,
    `sun ${status.sky.altDeg.toFixed(1)}° · ${status.sky.phase}`,
    `${renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1'}`,
  ].join('\n');
}

// --- Loop: capped frame rate, fully paused in the background ---
const clock = new THREE.Clock();
let elapsed = 0, acc = 0, frames = 0, fpsTimer = 0;
document.addEventListener('visibilitychange', () => {
  ambience.setPaused(document.hidden);
  clock.getDelta();
});

renderer.setAnimationLoop(() => {
  if (document.hidden) return;
  const dt = Math.min(clock.getDelta(), 0.25);
  acc += dt;
  fpsTimer += dt;
  if (fpsTimer >= 1) {
    status.fps = frames;
    frames = 0;
    fpsTimer = 0;
    updateReadout();
  }
  const minStep = 1 / settings.fpsCap;
  if (acc < minStep * 0.95) return;
  const step = Math.min(acc, 0.1);
  acc = 0;
  elapsed += step;

  controls.update();
  water.uniforms.uTime.value = elapsed;
  world.update(step, elapsed, settings.weather === 'rain' || settings.weather === 'snow');
  weather.update(step);
  renderer.render(scene, camera);
  status.calls = renderer.info.render.calls;
  frames++;
});

window.__booted = true;
updateReadout();
