// Little Shore test: the living island outside, your room inside, walking between them,
// and today's photo pinned to your wall.
import * as THREE from 'three';
import { createOutside } from './scene.js';
import { createInside, SLOT_COUNT } from './room.js';
import { lookFor } from './time.js';
import { Ambience } from './audio.js';
import { startCamera, stopCamera, grabFrame, fileToCanvas } from './capture.js';
import { loadPhotoURLs, addPhoto, clearPhotos, urlsToImages } from './photos.js';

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
const [outImg, inImg] = await Promise.all([loadImage('assets/outside.jpg'), loadImage('assets/inside.jpg')]);
const places = { outside: createOutside(renderer, outImg), inside: createInside(renderer, inImg) };
const loadMs = Math.round(performance.now() - t0);
let insidePanned = false; // first time inside on a phone: lean toward the photo wall
let where = 'outside';

let photoCount = 0;
async function refreshPhotos() {
  const urls = loadPhotoURLs();
  photoCount = urls.length;
  places.inside.setPhotos(await urlsToImages(urls));
}
refreshPhotos();

// --- Sizing ---
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.dprCap));
  renderer.setSize(w, h, false);
  for (const p of Object.values(places)) p.resize(w, h, renderer.getPixelRatio());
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
const ROOM_NIGHT = [0.3, 0.25, 0.3]; // the room at night before the lamp adds its warmth

function refreshLook() {
  const d = currentDate();
  const L = lookFor(d, settings.weather);
  status.look = L;
  for (const p of Object.values(places)) {
    const U = p.uniforms;
    U.uGrade.value.set(...L.grade);
    U.uLift.value.set(...L.lift);
    U.uSat.value = L.sat;
    U.uNight.value = L.night;
    U.uCloud.value = L.cloud;
    U.uRain.value = L.rain;
    U.uSnow.value = L.snow;
    U.uWind.value = L.wind;
  }
  const inG = L.grade.map((g, i) => g + (ROOM_NIGHT[i] - g) * L.night * 0.9);
  const inL = L.lift.map((l) => l * (1 - L.night));
  places.inside.uniforms.uInGrade.value.set(...inG);
  places.inside.uniforms.uInLift.value.set(...inL);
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

// --- Walking in and out ---
const ease = (k) => k * k * (3 - 2 * k);
let walk = null; // { to, t }
function go(to) {
  if (walk || where === to) return;
  walk = { to, t: 0 };
  ambience.setIndoor(to === 'inside');
}
function stepWalk(dt) {
  if (!walk) return places[where];
  walk.t = Math.min(1, walk.t + dt / 1.5);
  const fromP = places[where], toP = places[walk.to];
  const goingIn = walk.to === 'inside';
  let p;
  if (walk.t >= 0.5 && goingIn && !insidePanned) {
    toP.setPan(toP.maxPan * 0.7);
    insidePanned = true;
  }
  if (walk.t < 0.5) {
    // Move toward the door (or the window) and fade out.
    const k = ease(walk.t / 0.5);
    p = fromP;
    const c = goingIn ? fromP.door : fromP.window;
    p.uniforms.uZoomC.value.set(c.x, c.y);
    p.uniforms.uZoom.value = 1 + k * (goingIn ? 1.8 : 0.6);
    p.uniforms.uFade.value = k;
  } else {
    // Arrive: settle from slightly close in, and fade in.
    const k = ease((walk.t - 0.5) / 0.5);
    p = toP;
    const c = goingIn ? { x: 0.5, y: 0.45 } : toP.door;
    p.uniforms.uZoomC.value.set(c.x, c.y);
    p.uniforms.uZoom.value = 1 + (1 - k) * (goingIn ? 0.12 : 0.3);
    p.uniforms.uFade.value = 1 - k;
  }
  if (walk.t >= 1) {
    where = walk.to;
    walk = null;
    for (const q of Object.values(places)) { q.uniforms.uZoom.value = 1; q.uniforms.uFade.value = 0; }
    $('goOut').hidden = where !== 'inside';
    if (where === 'inside' && photoCount === 0) toast('Your wall is waiting for today\'s moment.');
  }
  return p;
}
$('goOut').addEventListener('click', () => go('outside'));

// --- Intro and sound ---
$('enter').addEventListener('click', () => {
  try { ambience.start(); } catch (e) { report('sound: ' + e.message); }
  $('intro').classList.add('gone');
});
$('mute').addEventListener('click', () => {
  ambience.setMuted(!ambience.muted);
  $('mute').classList.toggle('off', ambience.muted);
});

// --- Drag to look around, tap the door or the window ---
const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { startX: e.clientX, startY: e.clientY, pan: places[where].pan, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || walk) return;
  const w = window.innerWidth, h = window.innerHeight, p = places[where];
  const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  p.setPan(drag.pan - (dx / w) * p.uniforms.uScale.value.x);
  parallax.tx = Math.max(-1, Math.min(1, dx / (w * 0.4)));
  parallax.ty = Math.max(-1, Math.min(1, -dy / (h * 0.4)));
});
const endDrag = (e) => {
  if (!drag) return;
  if (drag.moved < 8 && !walk) {
    const p = places[where].toImage(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    if (where === 'outside' && places.outside.isDoor(p)) go('inside');
    else if (where === 'inside' && places.inside.isWindow(p)) go('outside');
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

// --- Today's moment: camera → photo on your wall ---
const video = $('video');
function closeCapture() {
  stopCamera(video);
  $('captureView').hidden = true;
}
async function pinPhoto(src) {
  const { list, saved } = addPhoto(src);
  photoCount = list.length;
  places.inside.setPhotos(await urlsToImages(list));
  places.inside.highlight(Math.min(list.length, SLOT_COUNT) - 1);
  places.inside.setPan(places.inside.maxPan); // turn toward the wall so the new photo is in view
  insidePanned = true;
  if (!saved) toast('Photo pinned, but this browser could not save it.');
  if (where === 'outside') go('inside');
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
  pinPhoto(frame);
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
    pinPhoto(c);
    status.camera = 'photo picker: photo added ✓';
  } catch (err) {
    report(err.message);
  }
});
$('clearPhotos').addEventListener('click', async () => {
  clearPhotos();
  await refreshPhotos();
  toast('Test photos cleared.');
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
$('tEffects').addEventListener('change', (e) => {
  for (const p of Object.values(places)) p.uniforms.uEffects.value = e.target.checked ? 1 : 0;
});
$('res').addEventListener('change', (e) => { settings.dprCap = parseFloat(e.target.value); resize(); });
$('fps').addEventListener('change', (e) => (settings.fpsCap = parseInt(e.target.value, 10)));

const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function updateReadout() {
  const pr = renderer.getPixelRatio();
  $('readout').textContent = [
    `fps ${status.fps} (cap ${settings.fpsCap})`,
    `res ${pr.toFixed(2)}× · ${canvas.width}×${canvas.height}`,
    `paintings loaded in ${loadMs} ms`,
    `home screen app: ${standalone() ? 'yes' : 'no'}`,
    `camera: ${status.camera}`,
    `photos on wall: ${photoCount}`,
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

  const p = stepWalk(step);
  const idleX = Math.sin(elapsed * 0.15) * 0.25, idleY = Math.sin(elapsed * 0.11 + 1) * 0.2;
  parallax.x += ((drag ? parallax.tx : idleX) - parallax.x) * Math.min(1, step * 4);
  parallax.y += ((drag ? parallax.ty : idleY) - parallax.y) * Math.min(1, step * 4);
  p.uniforms.uParallax.value.set(parallax.x, parallax.y);
  p.uniforms.uTime.value = elapsed;
  const hl = places.inside.uniforms.uHL;
  if (hl.value > 0 && !walk) hl.value = Math.max(0, hl.value - step / 3);
  p.render();
  frames++;
});

window.__booted = true;
updateReadout();
