// Little Shore test: the living island outside (painting), your 3D room inside,
// walking between them, and today's photo pinned to your wall.
import * as THREE from 'three';
import { createOutside } from './scene.js';
import { createRoom3D } from './room3d.js';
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
const status = { camera: 'not tried yet', fps: 0, look: { altDeg: 0, phase: '' }, room: 'loading…' };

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
const outside = createOutside(renderer, await loadImage('assets/outside.jpg'));
const loadMs = Math.round(performance.now() - t0);
let room = null;
const roomReady = createRoom3D(renderer, 'assets/room.glb').then((r) => {
  room = r;
  status.room = `ready in ${Math.round(performance.now() - t0)} ms`;
  resize();
  refreshLook();
  refreshPhotos();
  return r;
}).catch((e) => { status.room = 'FAILED'; report('room: ' + e.message); });
let where = 'outside';

let photoCount = loadPhotoURLs().length;
async function refreshPhotos() {
  const urls = loadPhotoURLs();
  photoCount = urls.length;
  room?.setPhotos(await urlsToImages(urls));
}

// --- Sizing ---
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.dprCap));
  renderer.setSize(w, h, false);
  outside.resize(w, h, renderer.getPixelRatio());
  room?.resize(w, h, renderer.getPixelRatio());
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
  const U = outside.uniforms;
  U.uGrade.value.set(...L.grade);
  U.uLift.value.set(...L.lift);
  U.uSat.value = L.sat;
  U.uNight.value = L.night;
  U.uCloud.value = L.cloud;
  U.uRain.value = L.rain;
  U.uSnow.value = L.snow;
  U.uWind.value = L.wind;
  room?.setLook(L);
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
async function go(to) {
  if (walk || where === to) return;
  if (to === 'inside' && !room) {
    toast('Opening the door…');
    await roomReady;
    if (!room) return;
  }
  if (to === 'inside') room.enterPose();
  walk = { to, t: 0 };
  ambience.setIndoor(to === 'inside');
}
// Returns what to draw this frame.
function stepWalk(dt) {
  if (!walk) return where;
  walk.t = Math.min(1, walk.t + dt / 1.5);
  const goingIn = walk.to === 'inside';
  const O = outside.uniforms;
  let show;
  if (walk.t < 0.5) {
    const k = ease(walk.t / 0.5);
    if (goingIn) {
      O.uZoomC.value.set(outside.door.x, outside.door.y);
      O.uZoom.value = 1 + k * 1.8;
      O.uFade.value = k;
      show = 'outside';
    } else {
      room.setFade(k);
      show = 'inside';
    }
  } else {
    const k = ease((walk.t - 0.5) / 0.5);
    if (goingIn) {
      room.setFade(1 - k);
      show = 'inside';
    } else {
      O.uZoomC.value.set(outside.door.x, outside.door.y);
      O.uZoom.value = 1 + (1 - k) * 0.3;
      O.uFade.value = 1 - k;
      show = 'outside';
    }
  }
  if (walk.t >= 1) {
    where = walk.to;
    walk = null;
    O.uZoom.value = 1;
    O.uFade.value = 0;
    room?.setFade(0);
    $('goOut').hidden = where !== 'inside';
    if (where === 'inside') toast(photoCount ? 'Drag to look around · tap the floor to walk' : 'This is your room. Drag to look around.');
  }
  return show;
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

// --- Input: outside pans the painting; inside moves through the room ---
const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (walk) return;
  if (where === 'inside') { room.pointerDown(e); return; }
  drag = { startX: e.clientX, startY: e.clientY, pan: outside.pan, moved: 0 };
});
canvas.addEventListener('pointermove', (e) => {
  if (walk) return;
  if (where === 'inside') { room.pointerMove(e); return; }
  if (!drag) return;
  const w = window.innerWidth, h = window.innerHeight;
  const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  outside.setPan(drag.pan - (dx / w) * outside.uniforms.uScale.value.x);
  parallax.tx = Math.max(-1, Math.min(1, dx / (w * 0.4)));
  parallax.ty = Math.max(-1, Math.min(1, -dy / (h * 0.4)));
});
const endPointer = (e) => {
  if (where === 'inside' && !walk) {
    const action = room.pointerUp(e);
    if (action === 'window' || action === 'door') go('outside');
    return;
  }
  if (!drag) return;
  if (drag.moved < 8 && !walk) {
    const p = outside.toImage(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    if (outside.isDoor(p)) go('inside');
  }
  drag = null;
  parallax.tx = 0;
  parallax.ty = 0;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => { if (where === 'inside' && !walk) { e.preventDefault(); room.wheel(e); } }, { passive: false });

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
  await roomReady;
  if (!room) return;
  room.setPhotos(await urlsToImages(list));
  if (!saved) toast('Photo pinned, but this browser could not save it.');
  if (where === 'outside') await go('inside');
  room.focusWall(Math.min(list.length, room.slotCount) - 1);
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
  outside.uniforms.uEffects.value = e.target.checked ? 1 : 0;
  room?.setEffects(e.target.checked);
});
$('tPaint').addEventListener('change', (e) => room?.setQuality({ paintOn: e.target.checked }));
$('roomScale').addEventListener('change', (e) => room?.setQuality({ renderScale: parseFloat(e.target.value) }));
$('res').addEventListener('change', (e) => { settings.dprCap = parseFloat(e.target.value); resize(); });
$('fps').addEventListener('change', (e) => (settings.fpsCap = parseInt(e.target.value, 10)));

const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function updateReadout() {
  const pr = renderer.getPixelRatio();
  $('readout').textContent = [
    `fps ${status.fps} (cap ${settings.fpsCap}) · ${where}`,
    `res ${pr.toFixed(2)}× · ${canvas.width}×${canvas.height}`,
    `island loaded in ${loadMs} ms · room ${status.room}`,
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

  const show = stepWalk(step);
  if (show === 'inside' && room) {
    room.render(step, elapsed);
  } else {
    const idleX = Math.sin(elapsed * 0.15) * 0.25, idleY = Math.sin(elapsed * 0.11 + 1) * 0.2;
    parallax.x += ((drag ? parallax.tx : idleX) - parallax.x) * Math.min(1, step * 4);
    parallax.y += ((drag ? parallax.ty : idleY) - parallax.y) * Math.min(1, step * 4);
    outside.uniforms.uParallax.value.set(parallax.x, parallax.y);
    outside.uniforms.uTime.value = elapsed;
    outside.render();
  }
  frames++;
});

window.__booted = true;
window.__debug = { go, room: () => room, settings }; // for testing only
updateReadout();
