// Photos on this phone only (DESIGN §10): IndexedDB, two sizes per moment — the painted ~320 px polaroid
// for the wall, and the photo as taken (up to 1024 px) for the album viewer and "Export my month".
// Loaded once into memory at start (initPhotos), so organize() stays synchronous. The browser is asked
// once to keep the storage persistent. No cap on how many. Old localStorage photos (v1: bare data URLs,
// v2: [{src, t}]) move over once; the old keys are removed only after the move has been written.
// Each photo is { id, t (ms timestamp), src (wall image URL), fullSrc (large image URL), blob, full }.
// The current month's photos hang on the wall; every earlier month becomes an album on the shelf
// (DESIGN §3: "When a month ends …"). A day begins at real sunrise (DESIGN §3), so a photo taken before
// sunrise on the 1st still belongs to the month before.
// Demo photos (demo.js) are generated in memory and only an on/off flag is stored: they never mix with,
// and can always be removed without touching, real photos.
import SunCalc from 'suncalc';
import { SEOUL } from './time.js';
import { demoPhotos } from './demo.js';
import { makeZip } from './zip.js';

const KEY_V1 = 'little-shore-photos-v1'; // old format: a bare list of data URLs (no dates)
const KEY = 'little-shore-photos-v2';     // old format: [{ src (data URL), t }]
const DEMO_KEY = 'little-shore-demo';
const SEEN_KEY = 'little-shore-albums-seen';
const PERSIST_KEY = 'little-shore-persist-asked';
const DB_NAME = 'little-shore', DB_VERSION = 1, STORE = 'photos';

const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

let db = null;    // IDBDatabase, or null when IndexedDB is unavailable (photos then last this session only)
let real = [];    // in-memory list, oldest first
let ready = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('no IndexedDB')); return; }
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('IndexedDB open failed'));
    r.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}
const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const txDone = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error || new Error('transaction failed')); });

function dataUrlToBlob(u) {
  const i = u.indexOf(',');
  const mime = /^data:([^;,]+)/.exec(u)?.[1] || 'image/jpeg';
  const bin = atob(u.slice(i + 1));
  const a = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
  return new Blob([a], { type: mime });
}
const canvasBlob = (c, type, q) => new Promise((resolve) => c.toBlob((b) => resolve(b), type, q));
function toItem({ id, t, blob, full = null }) {
  const src = URL.createObjectURL(blob);
  return { id, t, blob, full, src, fullSrc: full ? URL.createObjectURL(full) : src };
}
function release(p) {
  if (p.src?.startsWith('blob:')) URL.revokeObjectURL(p.src);
  if (p.fullSrc && p.fullSrc !== p.src && p.fullSrc.startsWith('blob:')) URL.revokeObjectURL(p.fullSrc);
}

// the old localStorage photos (v2 list plus any v1 leftovers, which count as this month's)
function legacyPhotos() {
  const v2 = read(KEY, []);
  const list = Array.isArray(v2) ? v2.filter((p) => p && typeof p.src === 'string' && p.src.startsWith('data:')) : [];
  const v1 = read(KEY_V1, null);
  if (Array.isArray(v1)) {
    const now = Date.now();
    v1.forEach((src, i) => { if (typeof src === 'string' && src.startsWith('data:')) list.push({ src, t: now - (v1.length - i) * 60000 }); });
  }
  return list;
}

// Ask the browser, once, to keep this storage (so photos aren't cleared under storage pressure).
async function askPersist() {
  if (read(PERSIST_KEY, false)) return;
  write(PERSIST_KEY, true);
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) return;
    await navigator.storage?.persist?.();
  } catch { /* not supported */ }
}

// Opens the store, moves old photos over, loads everything into memory. Safe to call more than once.
export function initPhotos() {
  if (ready) return ready;
  ready = (async () => {
    try { db = await openDB(); } catch { db = null; }
    const legacy = legacyPhotos();
    if (!db) {
      // (no IndexedDB, e.g. some private modes: show the old photos for this session and leave them where they are)
      real = legacy.map((p, i) => ({ id: `ls${i}`, t: p.t, src: p.src, fullSrc: p.src, blob: null, full: null }));
      return;
    }
    if (legacy.length) {
      try {
        // decode everything first (a damaged entry is skipped), then write it all in one transaction
        const recs = [];
        for (const p of legacy) { try { recs.push({ t: p.t, blob: dataUrlToBlob(p.src), full: null }); } catch { /* unreadable: skip */ } }
        const tx = db.transaction(STORE, 'readwrite');
        const done = txDone(tx);
        const st = tx.objectStore(STORE);
        for (const r of recs) st.add(r);
        await done;
        try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch { /* ignore */ }
      } catch (e) { console.warn('photos: migration failed, keeping the old copy', e); }
    }
    try {
      const recs = await reqP(db.transaction(STORE).objectStore(STORE).getAll());
      real = recs.filter((r) => r && r.blob).sort((a, b) => a.t - b.t).map(toItem);
    } catch (e) { console.warn('photos: could not read', e); real = []; }
    if (real.length) askPersist();
  })();
  return ready;
}

export function loadPhotos() { return real; }

export async function clearPhotos() {
  await initPhotos();
  real.forEach(release);
  real = [];
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch { /* storage blocked */ }
  if (db) {
    const tx = db.transaction(STORE, 'readwrite');
    const done = txDone(tx);
    tx.objectStore(STORE).clear();
    await done;
  }
}

// (for testing) remove one photo by id
export async function removePhoto(id) {
  await initPhotos();
  const i = real.findIndex((p) => p.id === id);
  if (i >= 0) { release(real[i]); real.splice(i, 1); }
  if (db) { const tx = db.transaction(STORE, 'readwrite'); const done = txDone(tx); tx.objectStore(STORE).delete(id); await done; }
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
  const mine = real.map((p) => ({ ...p, demo: false }));
  const demo = demoEnabled() ? demoPhotos(now) : [];
  const all = [...demo, ...mine].sort((a, b) => a.t - b.t);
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

// Adds a photo taken now; resolves to whether this browser kept a copy.
export async function addPhoto(srcCanvas, now = new Date()) {
  await initPhotos();
  const blob = await canvasBlob(paintedLook(srcCanvas), 'image/jpeg', 0.82);
  const full = await canvasBlob(srcCanvas, 'image/jpeg', 0.9);
  const rec = { t: now.getTime(), blob, full };
  if (db) {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const done = txDone(tx);
      rec.id = await reqP(tx.objectStore(STORE).add(rec));
      await done;
      real.push(toItem(rec));
      askPersist();
      return { saved: true };
    } catch (e) { console.warn('photos: could not save', e); }
  }
  rec.id = `mem${Date.now()}`;
  real.push(toItem(rec));
  return { saved: false };
}

const pad = (n) => String(n).padStart(2, '0');
// A .zip of a month's moments (the large copies when there are some), named by day:
// { blob, filename: 'little-shore-2026-11.zip', count }. Building it saves nothing.
export async function monthZip(key, photos) {
  const files = [], used = new Map();
  for (const p of photos) {
    const b = p.full || p.blob || await (await fetch(p.fullSrc || p.src)).blob();
    const d = dayOf(p.t);
    const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    const ext = b.type === 'image/png' ? 'png' : 'jpg';
    files.push({ name: `${base}${n > 1 ? `-${n}` : ''}.${ext}`, data: new Uint8Array(await b.arrayBuffer()), date: new Date(p.t) });
  }
  return { blob: makeZip(files), filename: `little-shore-${key}.zip`, count: files.length };
}
export { monthKey };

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
