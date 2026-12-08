// Test-only photo storage on this phone (localStorage). Version 1 moves this to IndexedDB with export.
const KEY = 'little-shore-photos-v1';
const MAX = 8;

export function loadPhotoURLs() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}

function saveURLs(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; }
}

export function clearPhotos() {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

// Soft "painted" look so photos sit naturally in the watercolor room: warmer, gentler contrast, paper grain.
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

// Adds a photo; returns the full list of data URLs (oldest first) and whether it was saved.
export function addPhoto(srcCanvas) {
  const url = paintedLook(srcCanvas).toDataURL('image/jpeg', 0.82);
  const list = [...loadPhotoURLs(), url].slice(-MAX);
  const saved = saveURLs(list);
  return { list, saved };
}

export function urlsToImages(urls) {
  return Promise.all(urls.map((u) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = u;
  }))).then((imgs) => imgs.filter(Boolean));
}
