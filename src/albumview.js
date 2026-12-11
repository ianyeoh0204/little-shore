// The album viewer: a calm glass overlay to look through one month's moments. A grid of little polaroids;
// tap one to see it large, then swipe / arrow keys / the ‹ › buttons to page; Esc or × to go back.
// Copy follows DESIGN §2: it says what is there ("14 moments"), never "of 30", no calendar with gaps.
import { dayOf } from './photos.js';

export function createAlbumViewer({ onOpen = () => {}, onClose = () => {}, onExport = null } = {}) {
  const root = document.createElement('div');
  root.id = 'albumView';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'avTitle');
  root.innerHTML = `
    <div class="av-panel">
      <header class="av-head">
        <div>
          <p class="av-eyebrow" id="avEyebrow">Album</p>
          <h2 id="avTitle">—</h2>
          <p class="av-sub" id="avSub"></p>
        </div>
        <div class="av-actions">
        <button class="av-export" id="avExport" aria-label="Save this month's photos as a zip file" title="Save a copy of this month's photos (.zip)">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Export</span>
        </button>
        <button class="av-close" id="avClose" aria-label="Close the album">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
        </div>
      </header>
      <div class="av-grid" id="avGrid"></div>
      <div class="av-big" id="avBig" hidden>
        <button class="av-nav prev" id="avPrev" aria-label="Previous photo">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <figure class="av-photo" id="avFigure">
          <img id="avImg" alt="">
          <figcaption id="avCap"></figcaption>
        </figure>
        <button class="av-nav next" id="avNext" aria-label="Next photo">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="av-back" id="avBack">All photos</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const grid = $('avGrid'), big = $('avBig'), img = $('avImg'), cap = $('avCap');
  let album = null, index = -1, lastFocus = null;

  const fmtDay = (t) => dayOf(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

  function showGrid() {
    index = -1;
    big.hidden = true;
    grid.hidden = false;
    root.classList.remove('enlarged');
  }
  function show(i) {
    const n = album.photos.length;
    index = ((i % n) + n) % n;
    const p = album.photos[index];
    img.src = p.fullSrc || p.src;
    img.alt = `A moment from ${fmtDay(p.t)}`;
    cap.textContent = fmtDay(p.t);
    grid.hidden = true;
    big.hidden = false;
    root.classList.add('enlarged');
    $('avPrev').hidden = $('avNext').hidden = n < 2;
    big.classList.remove('turn'); void big.offsetWidth; big.classList.add('turn');
  }

  function open(a) {
    album = a;
    lastFocus = document.activeElement;
    $('avEyebrow').textContent = a.demo ? 'A sample album' : 'Album';
    $('avTitle').textContent = a.name;
    const n = a.photos.length;
    $('avSub').textContent = `${a.year} · ${n} ${n === 1 ? 'moment' : 'moments'}`;
    grid.innerHTML = '';
    a.photos.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'av-thumb';
      b.style.setProperty('--tilt', `${((i * 37) % 7 - 3) * 0.6}deg`);
      b.setAttribute('aria-label', `Open the moment from ${fmtDay(p.t)}`);
      const im = document.createElement('img');
      im.src = p.src; im.alt = ''; im.loading = 'lazy';
      b.appendChild(im);
      b.addEventListener('click', () => show(i));
      grid.appendChild(b);
    });
    showGrid();
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add('open'));
    onOpen();
    $('avClose').focus({ preventScroll: true });
  }
  function close() {
    if (root.hidden) return;
    root.classList.remove('open');
    setTimeout(() => { root.hidden = true; grid.innerHTML = ''; }, 260);
    album = null;
    onClose();
    lastFocus?.focus?.({ preventScroll: true });
  }

  $('avClose').addEventListener('click', close);
  const exportBtn = $('avExport');
  exportBtn.hidden = !onExport;
  exportBtn.addEventListener('click', async () => {
    if (!album || exportBtn.disabled) return;
    exportBtn.disabled = true;
    exportBtn.querySelector('span').textContent = 'Preparing…';
    try { await onExport(album); } finally { exportBtn.disabled = false; exportBtn.querySelector('span').textContent = 'Export'; }
  });
  $('avBack').addEventListener('click', showGrid);
  $('avPrev').addEventListener('click', () => show(index - 1));
  $('avNext').addEventListener('click', () => show(index + 1));
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  window.addEventListener('keydown', (e) => {
    if (root.hidden || !album) return;
    if (e.key === 'Escape') { e.preventDefault(); if (index >= 0) showGrid(); else close(); }
    else if (index >= 0 && e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
    else if (index >= 0 && e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    e.stopPropagation();
  }, true);
  // swipe to page
  let sx = null, sy = 0;
  $('avFigure').addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  $('avFigure').addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
  });

  return { open, close, get isOpen() { return !root.hidden; }, show, showGrid };
}
