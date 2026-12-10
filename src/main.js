// Little Shore: a small realistic island you can walk around, with your hut and today's photo on its board.
import { createWorld } from './world/world.js';
import { setQualityLevel, QUALITY } from './world/quality.js';
import { lookFor, skyPositions } from './time.js';
import { Ambience } from './audio.js';
import { startCamera, stopCamera, grabFrame, fileToCanvas } from './capture.js';
import { addPhoto, clearPhotos, urlsToImages, srcToImage, organize, setDemo, demoEnabled } from './photos.js';
import { createAlbumViewer } from './albumview.js';

const $ = (id) => document.getElementById(id);
const report = window.__report || console.error;

const settings = {
  dprCap: 2,
  fpsCap: 60,
  live: true,
  hour: new Date().getHours() + new Date().getMinutes() / 60,
  weather: 'clear',
  motion: true,
};
const status = { camera: 'not tried yet', fps: 0 };

const canvas = $('scene');
const t0 = performance.now();
const world = createWorld(canvas);
const loadMs = Math.round(performance.now() - t0);
const ambience = new Ambience();
world.onInsideChange((inside) => ambience.setIndoor(inside));

// --- Photos: this month on the wall, earlier months as albums on the shelf ---
let photoCount = 0, albums = [];
const photoNow = () => settings.photoDate ?? new Date(); // (__debug.photosAt can pretend it's another day)
let pendingAlbumNote = null;
async function refreshPhotos({ announce = true } = {}) {
  const o = organize(photoNow());
  photoCount = o.wall.length;
  albums = o.albums;
  world.setPhotos(await urlsToImages(o.wall.map((p) => p.src)));
  // cover: the month's first moment
  const covers = await Promise.all(albums.map((a) => srcToImage(a.photos[0].src)));
  world.setAlbums(albums.map((a, i) => ({ key: a.key, name: a.name, year: a.year, cover: covers[i] })));
  if (announce && o.newAlbums.length) {
    const a = albums.find((x) => x.key === o.newAlbums[0]);
    pendingAlbumNote = `${a.name}’s moments are now an album on the shelf.`;
    if ($('intro').classList.contains('gone')) { toast(pendingAlbumNote); pendingAlbumNote = null; }
  }
}
refreshPhotos();

// --- Sizing ---
const resize = () => world.resize(settings.dprCap);
window.addEventListener('resize', resize);

// --- Time and weather ---
function currentDate() {
  const d = new Date();
  if (settings.dayOffset) d.setDate(d.getDate() + settings.dayOffset); // (__debug.setDay: see another night's moon)
  if (settings.live) return d;
  d.setHours(Math.floor(settings.hour), Math.round((settings.hour % 1) * 60), 0, 0);
  return d;
}
const fmtTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const LABEL = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow' };

function refreshLook() {
  const d = currentDate();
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

function inputs(forceEnv = false) {
  const date = currentDate();
  return { date, pos: skyPositions(date), look: lookFor(date, settings.weather), weather: settings.weather, motion: settings.motion, forceEnv };
}

// --- Toast ---
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 2800);
}

// --- Intro, hint and sound ---
function showHint() {
  const h = $('hint');
  const touch = matchMedia('(pointer: coarse)').matches;
  h.textContent = touch ? 'Drag to look around · the left side of the screen walks · Stroll for a slow walk' : 'Drag to look around · WASD or arrows to walk · Stroll for a slow walk around';
  h.hidden = false;
  setTimeout(() => h.classList.add('show'), 1200);
  const hide = () => { h.classList.remove('show'); setTimeout(() => (h.hidden = true), 1600); };
  setTimeout(hide, 7000);
}
function stepIn(withStroll = false) {
  try { ambience.start(); ambience.setIndoor(world.status.inside); } catch (e) { report('sound: ' + e.message); }
  $('intro').classList.add('gone');
  if (withStroll) setTimeout(() => world.stroll.start(), 900);
  else showHint();
  if (pendingAlbumNote) { const note = pendingAlbumNote; pendingAlbumNote = null; setTimeout(() => toast(note), 2500); }
}
$('enter').addEventListener('click', () => stepIn(false));
$('enterStroll').addEventListener('click', () => stepIn(true));

// --- Stroll: a slow walk around the island and back home (any key, drag or tap takes over) ---
$('stroll').addEventListener('click', () => world.stroll.toggle());
world.stroll.onChange((on) => {
  $('stroll').setAttribute('aria-pressed', String(on));
  $('stroll').querySelector('span').textContent = on ? 'Strolling…' : 'Stroll';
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

// --- Today's moment: camera → polaroid on the board in your hut ---
const video = $('video');
function closeCapture() {
  stopCamera(video);
  $('captureView').hidden = true;
}
async function pinPhoto(src) {
  const { saved } = addPhoto(src, photoNow());
  await refreshPhotos();
  toast(saved ? 'Pinned to the board in your hut.' : 'Pinned to the board in your hut (this browser can’t keep a copy).');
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
  status.camera = 'live camera: photo taken';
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
    await pinPhoto(c);
    status.camera = 'photo picker: photo added';
  } catch (err) {
    report(err.message);
  }
});
$('clearPhotos').addEventListener('click', async () => {
  clearPhotos();
  await refreshPhotos();
  toast('Test photos cleared.');
});
$('demoOn').addEventListener('click', async () => {
  setDemo(true);
  await refreshPhotos();
  toast('Demo photos are on the wall, and sample albums on the shelf.');
});
$('demoOff').addEventListener('click', async () => {
  setDemo(false);
  await refreshPhotos();
  toast('Demo photos cleared.');
});

// --- Albums: tap one on the shelf to look through that month ---
const viewer = createAlbumViewer({
  onOpen: () => { world.stroll.stop(); world.controls.setEnabled(false); world.hoverAlbum(null); canvas.style.cursor = ''; },
  onClose: () => world.controls.setEnabled(true),
});
function openAlbum(key) {
  const a = albums.find((x) => x.key === key);
  if (a) viewer.open(a);
}
world.controls.onTap = (cx, cy) => {
  if (!world.status.inside) return false; // (albums are only reachable from inside the hut)
  const key = world.pickAlbum(cx, cy);
  if (key) { openAlbum(key); return true; }
  return false;
};
// a hand cursor and a little lift when pointing at an album
let hoverT = 0;
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons || viewer.isOpen) return;
  const now = performance.now();
  if (now - hoverT < 80) return;
  hoverT = now;
  const key = world.status.inside ? world.pickAlbum(e.clientX, e.clientY) : null;
  world.hoverAlbum(key);
  canvas.style.cursor = key ? 'pointer' : '';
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
$('tEffects').addEventListener('change', (e) => (settings.motion = e.target.checked));
$('quality').addEventListener('change', (e) => { setQualityLevel(e.target.value); resize(); });
$('res').addEventListener('change', (e) => { settings.dprCap = parseFloat(e.target.value); resize(); });
$('fps').addEventListener('change', (e) => (settings.fpsCap = parseInt(e.target.value, 10)));

const standalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
function updateReadout() {
  const info = world.renderer.info.render;
  const p = world.controls.state;
  const s = world.status;
  $('readout').textContent = [
    `fps ${status.fps} (cap ${settings.fpsCap}) · ${QUALITY.level}`,
    `draws ${info.calls} · tris ${(info.triangles / 1000).toFixed(0)}k`,
    `res ${s.dpr.toFixed(2)}× · ${canvas.width}×${canvas.height}`,
    `pos ${p.x.toFixed(1)}, ${p.feet.toFixed(2)}, ${p.z.toFixed(1)} · ${s.inside ? 'inside' : 'outside'}${p.wading > 0.02 ? ' · wading' : ''}`,
    `sun ${s.sunAlt.toFixed(1)}°${s.lampOn ? ' · lamp on' : ''}`,
    `world built in ${loadMs} ms`,
    `home screen app: ${standalone() ? 'yes' : 'no'}`,
    `camera: ${status.camera}`,
    `photos on board: ${photoCount}${demoEnabled() ? ' (with demo)' : ''} · albums ${albums.length}`,
  ].join('\n');
}

// --- Loop: capped frame rate, paused in the background ---
let last = performance.now(), elapsed = 0, acc = 0, frames = 0, fpsTimer = 0;
document.addEventListener('visibilitychange', () => {
  ambience.setPaused(document.hidden);
  last = performance.now();
});

function frame(step, forceEnv = false) {
  if (settings.motion) elapsed += step;
  world.update(step, elapsed, inputs(forceEnv));
  world.render();
}

world.renderer.setAnimationLoop(() => {
  if (document.hidden) return;
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;
  acc += dt;
  fpsTimer += dt;
  if (fpsTimer >= 1) {
    status.fps = frames;
    frames = 0;
    fpsTimer = 0;
    updateReadout();
  }
  if (acc < (1 / settings.fpsCap) * 0.92) return;
  const step = Math.min(acc, 0.1);
  acc = 0;
  try {
    frame(step);
  } catch (e) {
    report('frame: ' + e.message);
    world.renderer.setAnimationLoop(null);
  }
  frames++;
});

try { frame(0.016, true); world.precompile(); } catch (e) { report('start: ' + e.message); }
window.__booted = true;
// For testing / screenshots only. Each call renders a frame synchronously.
window.__debug = {
  world,
  settings,
  teleport(x, y, z, yaw, pitch) {
    world.controls.teleport(x, y, z, yaw, pitch);
    frame(0.016, true);
    frame(0.016);
  },
  setHour(h) {
    settings.live = false;
    settings.hour = h;
    $('live').checked = false;
    $('hour').value = h;
    refreshLook();
    frame(0.016, true);
  },
  // Look at another day (e.g. a full moon): days from today; setDay(0) returns to today.
  setDay(days = 0) {
    settings.dayOffset = days;
    refreshLook();
    frame(0.016, true);
  },
  setWeather(w) {
    settings.weather = w;
    $('weather').value = w;
    refreshLook();
    frame(0.016, true);
  },
  frame,
  viewer,
  get albums() { return albums; },
  openAlbum(i = 0) { const a = albums[i]; if (a) viewer.open(a); return a?.key ?? null; },
  // Pretend "now" is another date for the wall/album split (e.g. '2027-01-02T09:00'); photosAt() resets.
  async photosAt(dateStr) { settings.photoDate = dateStr ? new Date(dateStr) : undefined; await refreshPhotos(); return { wall: photoCount, albums: albums.map((a) => `${a.key} ${a.photos.length}${a.demo ? ' demo' : ''}`) }; },
  // Hide the app UI (for clean screenshots); show it again with hideUI(false).
  hideUI(hide = true) {
    for (const id of ['intro', 'topbar', 'bottom', 'testPanel', 'hint', 'toast', 'albumView']) { const e = $(id); if (e) e.style.visibility = hide ? 'hidden' : ''; }
  },
  // Average GPU+CPU frame time over n synchronous frames (forces the GPU to finish before and after).
  timeFrames(n = 30) {
    const gl = world.renderer.getContext();
    const px = new Uint8Array(4);
    frame(0.016);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) frame(0.016);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const info = world.renderer.info.render;
    return { ms: +((performance.now() - t0) / n).toFixed(1), draws: info.calls, tris: info.triangles, width: canvas.width };
  },
  // Let eased things (inside/outside blend, lamps, rain, wetness, look damping) settle: n frames of dt.
  settle(n = 60, dt = 0.1) {
    for (let i = 0; i < n; i++) frame(dt);
    frame(0.016);
  },
  // Screenshot helper: time, weather, then stand at (x, z) facing (lookX, lookZ); y = feet height (optional).
  view({ hour, weather = settings.weather, x, z, lookX, lookZ, pitch = -0.03, y } = {}) {
    if (weather !== settings.weather) this.setWeather(weather);
    if (hour !== undefined) this.setHour(hour);
    const yaw = Math.atan2(-(lookX - x), -(lookZ - z));
    world.controls.teleport(x, y, z, yaw, pitch);
    this.settle();
    const s = world.status;
    return { inside: s.inside, sunAlt: +s.sunAlt.toFixed(1), lampOn: s.lampOn, exposure: +world.renderer.toneMappingExposure.toFixed(3) };
  },
};
updateReadout();
