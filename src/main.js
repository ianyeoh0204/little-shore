// Phase 1 test: the painted outside scene with live water, wind, light, weather, sound and the camera.
import * as THREE from 'three';
import { createPaintedScene } from './scene.js';
import { lookFor } from './time.js';
import { Ambience } from './audio.js';
import { startCamera, stopCamera, grabFrame, fileToCanvas } from './capture.js';

const $ = (id) => document.getElementById(id);
const report = window.__report || console.error;

const settings = {
  dprCap: 1.5,
  fpsCap: 30,
  live: true,
  hour: new Date().getHours() + new Date().getMinutes() / 60,
  weather: 'clear',
};
const status = { camera: 'not tried yet', fps: 0, look: { altDeg: 0, phase: '' } };

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const ambience = new Ambience();

const t0 = performance.now();
const painting = await loadImage('assets/outside.jpg');
const scene = createPaintedScene(renderer, painting);
const loadMs = Math.round(performance.now() - t0);

// --- Sizing ---
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.dprCap));
  renderer.setSize(w, h, false);
  scene.resize(w, h, renderer.getPixelRatio());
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
const LABEL = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow' };

function refreshLook() {
  const d = currentDate();
  const L = lookFor(d, settings.weather);
  status.look = L;
  const U = scene.uniforms;
  U.uGrade.value.set(...L.grade);
  U.uLift.value.set(...L.lift);
  U.uSat.value = L.sat;
  U.uNight.value = L.night;
  U.uCloud.value = L.cloud;
  U.uRain.value = L.rain;
  U.uSnow.value = L.snow;
  U.uWind.value = L.wind;
  ambience.setWeather(settings.weather);
  $('clock').textContent = `${fmtTime(d)} · ${LABEL[settings.weather]}`;
  if (settings.live) {
    settings.hour = d.getHours() + d.getMinutes() / 60;
    $('hour').value = settings.hour;
  }
  $('hourOut').textContent = fmtTime(d);
}
refreshLook();
setInterval(() => settings.live && refreshLook(), 15000);

// --- Toast ---
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 2600);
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

// --- Drag to look around, tap the door ---
const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, pan: scene.pan, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const w = window.innerWidth, h = window.innerHeight;
  const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  scene.setPan(drag.pan - (dx / w) * scene.uniforms.uScale.value.x);
  parallax.tx = Math.max(-1, Math.min(1, dx / (w * 0.4)));
  parallax.ty = Math.max(-1, Math.min(1, -dy / (h * 0.4)));
});
const endDrag = (e) => {
  if (!drag) return;
  if (drag.moved < 8) {
    const p = scene.toImage(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    if (scene.isDoor(p)) toast('Your room is through this door. Coming in the next step.');
  }
  drag = null;
  parallax.tx = 0;
  parallax.ty = 0;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// --- Prompt ---
const PROMPTS = ['Something you drank today', 'The sky right now', 'Anything in front of you', 'Something small', 'Something warm', 'Some light'];
let promptIdx = 0;
$('prompt').addEventListener('click', () => {
  promptIdx = (promptIdx + 1) % PROMPTS.length;
  $('prompt').textContent = PROMPTS[promptIdx];
});

// --- Camera test: the photo wall lives inside the room, which comes next ---
const video = $('video');
function closeCapture() {
  stopCamera(video);
  $('captureView').hidden = true;
}
function showShot(src) {
  const c = $('shotCanvas'), g = c.getContext('2d');
  g.drawImage(src, 0, 0, c.width, c.height);
  $('shot').hidden = false;
  setTimeout(() => ($('shot').hidden = true), 2800);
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
  showShot(frame);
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
    showShot(c);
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
  refreshLook();
});
$('live').addEventListener('change', (e) => { settings.live = e.target.checked; refreshLook(); });
$('weather').addEventListener('change', (e) => { settings.weather = e.target.value; refreshLook(); });
$('tEffects').addEventListener('change', (e) => (scene.uniforms.uEffects.value = e.target.checked ? 1 : 0));
$('res').addEventListener('change', (e) => { settings.dprCap = parseFloat(e.target.value); resize(); });
$('fps').addEventListener('change', (e) => (settings.fpsCap = parseInt(e.target.value, 10)));

const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function updateReadout() {
  const pr = renderer.getPixelRatio();
  $('readout').textContent = [
    `fps ${status.fps} (cap ${settings.fpsCap})`,
    `res ${pr.toFixed(2)}× · ${canvas.width}×${canvas.height}`,
    `painting loaded in ${loadMs} ms`,
    `home screen app: ${standalone() ? 'yes' : 'no'}`,
    `camera: ${status.camera}`,
    `sun ${status.look.altDeg.toFixed(1)}° · ${status.look.phase}`,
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
  if (acc < (1 / settings.fpsCap) * 0.95) return;
  const step = Math.min(acc, 0.1);
  acc = 0;
  elapsed += step;

  // Gentle idle drift, plus a soft spring back after dragging.
  const idleX = Math.sin(elapsed * 0.15) * 0.25, idleY = Math.sin(elapsed * 0.11 + 1) * 0.2;
  parallax.x += ((drag ? parallax.tx : idleX) - parallax.x) * Math.min(1, step * 4);
  parallax.y += ((drag ? parallax.ty : idleY) - parallax.y) * Math.min(1, step * 4);
  scene.uniforms.uParallax.value.set(parallax.x, parallax.y);
  scene.uniforms.uTime.value = elapsed;
  scene.render();
  frames++;
});

window.__booted = true;
updateReadout();
