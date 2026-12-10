// Photos on this phone (localStorage for now; version 1 moves this to IndexedDB with export).
// Each photo is { src (data URL), t (ms timestamp) }. The current month's photos hang on the wall; every
// earlier month becomes an album on the shelf (DESIGN §3: "When a month ends …"). A day begins at real
// sunrise (DESIGN §3), so a photo taken before sunrise on the 1st still belongs to the month before.
// Demo photos (demo.js) are generated in memory and only an on/off flag is stored: they never mix with,
// and can always be removed without touching, real photos.
import SunCalc from 'suncalc';
import { SEOUL } from './time.js';
import { demoPhotos } from './demo.js';

const KEY_V1 = 'little-shore-photos-v1'; // old format: a bare list of data URLs (no dates)
const KEY = 'little-shore-photos-v2';
const DEMO_KEY = 'little-shore-demo';
const SEEN_KEY = 'little-shore-albums-seen';
const MAX = 124; // about four months of daily photos at the wall size (~30 KB each)

const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// One-time migration of the old undated list: those photos count as this month's.
function migrate() {
  const old = read(KEY_V1, null);
  if (!Array.isArray(old)) return;
  const now = Date.now();
  const list = [...read(KEY, []), ...old.map((src, i) => ({ src, t: now - (old.length - i) * 60000 }))];
  if (write(KEY, list.slice(-MAX))) { try { localStorage.removeItem(KEY_V1); } catch { /* ignore */ } }
}
migrate();

export function loadPhotos() {
  const list = read(KEY, []);
  return Array.isArray(list) ? list.filter((p) => p && typeof p.src === 'string') : [];
}

export function clearPhotos() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch { /* storage blocked */ }
}

export const demoEnabled = () => read(DEMO_KEY, false) === true;
export function setDemo(on) { if (on) write(DEMO_KEY, true); else { try { localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ } } }

// The "day" a moment belongs to: before today's sunrise it is still yesterday.
export function dayOf(t) {
  const d = new Date(t);
  let sunrise = null;
  // (ask for that calendar day's sunrise via local noon: just after midnight SunCalc would return the previous day's)
  try { sunrise = SunCalc.getTimes(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12), SEOUL.lat, SEOUL.lng).sunrise; } catch { /* polar edge cases */ }
  if (sunrise && !isNaN(sunrise) && d < sunrise) d.setDate(d.getDate() - 1);
  return d;
}
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Wall (this month) and albums (earlier months, newest first) as of `now`.
// Returns { wall: [photo], albums: [{ key, name, year, photos, demo }], newAlbums: [key] }
export function organize(now = new Date()) {
  const current = monthKey(dayOf(now.getTime()));
  const real = loadPhotos().map((p) => ({ ...p, demo: false }));
  const demo = demoEnabled() ? demoPhotos(now) : [];
  const all = [...demo, ...real].sort((a, b) => a.t - b.t);
  const wall = [];
  const groups = new Map();
  for (const p of all) {
    const k = monthKey(dayOf(p.t));
    if (k >= current) { wall.push(p); continue; } // (a clock set back still keeps the photo on the wall)
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const albums = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, photos]) => {
    const [y, m] = key.split('-').map(Number);
    return { key, name: MONTHS[m - 1], year: y, photos, demo: photos.every((p) => p.demo) };
  });
  // a month that just turned into an album (real photos only) gets one gentle line, once
  const seen = new Set(read(SEEN_KEY, []));
  const newAlbums = albums.filter((a) => !a.demo && !seen.has(a.key)).map((a) => a.key);
  if (newAlbums.length) write(SEEN_KEY, [...seen, ...newAlbums]);
  return { wall, albums, newAlbums };
}

// Soft "painted" look so photos sit naturally in the cozy room: warmer, gentler contrast, a little grain.
function paintedLook(src, size = 320) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, size, size);
  const img = g.getImageData(0, 0, size, size), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], gg = d[i + 1], b = d[i + 2];
    const l = 0.299 * r + 0.587 * gg + 0.114 * b;
    r = l + (r - l) * 1.12; gg = l + (gg - l) * 1.12; b = l + (b - l) * 1.12;
    r = 18 + r * 0.9 + 10; gg = 16 + gg * 0.9 + 4; b = 14 + b * 0.88;
    const n = (Math.random() - 0.5) * 10;
    d[i] = r + n; d[i + 1] = gg + n; d[i + 2] = b + n;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Adds a photo taken now; returns whether this browser kept a copy.
export function addPhoto(srcCanvas, now = new Date()) {
  const src = paintedLook(srcCanvas).toDataURL('image/jpeg', 0.82);
  const list = [...loadPhotos(), { src, t: now.getTime() }].slice(-MAX);
  return { saved: write(KEY, list) };
}

// data URLs → loaded <img> elements (failed ones dropped); cached so re-organizing is cheap.
const imgCache = new Map();
export function srcToImage(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imgCache.set(src, p);
  if (imgCache.size > 400) imgCache.delete(imgCache.keys().next().value);
  return p;
}
export function urlsToImages(urls) {
  return Promise.all(urls.map(srcToImage)).then((imgs) => imgs.filter(Boolean));
}
