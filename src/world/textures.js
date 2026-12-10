// Canvas-generated textures (no downloaded assets). Stage 5 will replace most with richer
// procedural materials; keep the function names so callers don't change.
import * as THREE from 'three';
import { makeSimplex2, mulberry32 } from './noise.js';

const cache = new Map();
const sn = makeSimplex2(99);

function finish(canvas, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const cached = (key, fn) => {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
};

function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * sn(x * f, y * f); f *= 2; a *= 0.5; }
  return s;
}

// Wooden boards. One texture tile = `tile` metres; boards run along u (horizontal).
// tone: [r,g,b] 0..255 base; weather: 0..1 greying; boards: count per tile.
// vary: 0..1 board-to-board tone variation (whitewashed boards want little).
// soft: 0..1 — how much grain, knots and board gaps show (lower = calmer, more stylised)
export function woodTexture({ key = 'wood', boards = 6, tone = [150, 110, 72], weather = 0.3, seed = 1, size = 512, gap = 0.012, vary = 1, soft = 1 } = {}) {
  return cached(key, () => {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    const d = img.data;
    const rand = mulberry32(seed);
    const bh = size / boards;
    const boardTone = [], joints = [];
    for (let b = 0; b < boards; b++) {
      const k = 1 + (rand() - 0.5) * 0.34 * vary - 0.03;
      const warm = (rand() - 0.5) * 0.12 * vary;
      boardTone.push([k * (1 + warm), k, k * (1 - warm)]);
      joints.push(rand() < 0.35 ? [rand() * size] : []);
    }
    const grey = [128, 124, 118];
    for (let y = 0; y < size; y++) {
      const b = Math.floor(y / bh), v = (y - b * bh) / bh;
      const bt = boardTone[b];
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // grain: lines run along the board, gently warped
        const warp = fbm(u * 1.2 + b * 7.3, v * 1.1 + b * 3.1, 3);
        const grain = Math.sin((v * 7 + warp * 1.6 + b * 0.37) * Math.PI * 2);
        const fibre = sn(u * 90 + b * 11, v * 26) * 0.5 + sn(u * 30, v * 60 + b) * 0.5;
        const blotch = fbm(u * 2.5 + b, v * 0.8 - b, 2);
        let k = 0.9 + (0.045 * grain + 0.035 * fibre + 0.09 * blotch) * (0.4 + 0.6 * vary) * soft;
        // occasional knot
        const kn = sn(u * 6 + b * 5.1, v * 1.8 + b);
        if (kn > 0.86 && soft > 0.7) k *= 0.72 + (1 - kn) * 2;
        // board edges: soft dark gap and slight bevel
        const edge = Math.min(v, 1 - v);
        let gapK = 1;
        const gk = 1 - 0.7 * Math.max(soft, 0.45);
        if (edge < gap) gapK = gk;
        else if (edge < gap * 3) gapK = 1 - (1 - gk) * 0.3 * (1 - (edge - gap) / (gap * 2)) - 0.0;
        for (const jx of joints[b]) if (Math.abs(x - jx) < 1.5) gapK = Math.min(gapK, gk + 0.1);
        const i = (y * size + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          let val = tone[ch] * bt[ch] * k;
          val = val * (1 - weather) + grey[ch] * k * weather * (0.9 + 0.2 * bt[ch]);
          d[i + ch] = Math.max(0, Math.min(255, val * gapK));
        }
        d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c);
  });
}

// Straw thatch: u across the roof, v down the slope. Rows with a shadowed lower edge.
export function thatchTexture() {
  return cached('thatch', () => {
    const W = 512, H = 512;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = '#6b5638';
    g.fillRect(0, 0, W, H);
    const rand = mulberry32(5);
    const rows = 4;
    const rh = H / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      for (let i = 0; i < 2600; i++) {
        const x = rand() * W;
        const y = y0 + rand() * rh * 0.9 - rh * 0.25;
        const len = rh * (0.5 + rand() * 0.8);
        const tone = 0.55 + rand() * 0.5;
        const hue = rand();
        const col = hue < 0.6 ? [176, 146, 98] : hue < 0.85 ? [140, 118, 84] : [196, 172, 124];
        g.strokeStyle = `rgba(${col[0] * tone | 0},${col[1] * tone | 0},${col[2] * tone | 0},0.85)`;
        g.lineWidth = 0.8 + rand() * 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + (rand() - 0.5) * 8, y + len * 0.5, x + (rand() - 0.5) * 12, y + len);
        g.stroke();
      }
      // shadow at the bottom of each row and a ragged edge
      const grd = g.createLinearGradient(0, y0 + rh * 0.78, 0, y0 + rh);
      grd.addColorStop(0, 'rgba(30,20,10,0)');
      grd.addColorStop(1, 'rgba(30,20,10,0.55)');
      g.fillStyle = grd;
      g.fillRect(0, y0 + rh * 0.78, W, rh * 0.22);
    }
    return finish(c);
  });
}

export function corkTexture() {
  return cached('cork', () => {
    const S = 512;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    const rand = mulberry32(8);
    // light honey cork: soft mottling and fine granules (calm, not gritty)
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0;
      const n = fbm(x / 60, y / 60, 3) * 0.08 + fbm(x / 6, y / 6, 2) * 0.06 + (rand() - 0.5) * 0.08;
      const k = 0.94 + n;
      d[i * 4] = 214 * k; d[i * 4 + 1] = 170 * k; d[i * 4 + 2] = 118 * k; d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(150,104,62,0.22)' : 'rgba(246,214,170,0.3)';
      const r = 0.5 + rand() * 1.3;
      g.beginPath(); g.arc(rand() * S, rand() * S, r, 0, Math.PI * 2); g.fill();
    }
    return finish(c);
  });
}

// Patchwork quilt: squares of printed fabrics with stitched seams.
export function quiltTexture() {
  return cached('quilt', () => {
    const S = 1024, n = 8, cs = S / n;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rand = mulberry32(21);
    const palette = ['#ef6f5a', '#3fb8b0', '#f2b04a', '#f8ecd2', '#6cc3e0', '#f29a8a', '#8cc49a', '#f7d877', '#2a9aa0', '#f6b894', '#e85d6f', '#fbe3b0'];
    const pick = () => palette[Math.floor(rand() * palette.length)];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i * cs, y = j * cs;
        const a = pick(); let b = pick();
        if (b === a) b = '#f7efe0';
        g.fillStyle = a;
        g.fillRect(x, y, cs, cs);
        const kind = Math.floor(rand() * 6);
        g.save();
        g.beginPath(); g.rect(x, y, cs, cs); g.clip();
        g.fillStyle = b; g.strokeStyle = b;
        if (kind === 0) { // stripes
          g.lineWidth = cs / 14;
          for (let k = -cs; k < cs * 2; k += cs / 6) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k - cs, y + cs); g.stroke(); }
        } else if (kind === 1) { // dots
          for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) {
            g.beginPath(); g.arc(x + (xx + 0.5 + (yy % 2) * 0.5) * cs / 6, y + (yy + 0.5) * cs / 6, cs / 34, 0, Math.PI * 2); g.fill();
          }
        } else if (kind === 2) { // checks
          const q = cs / 8;
          g.globalAlpha = 0.55;
          for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) if ((xx + yy) % 2) g.fillRect(x + xx * q, y + yy * q, q, q);
          g.globalAlpha = 1;
        } else if (kind === 3) { // little flowers
          for (let k = 0; k < 9; k++) {
            const fx = x + rand() * cs, fy = y + rand() * cs;
            for (let p = 0; p < 5; p++) {
              const an = (p / 5) * Math.PI * 2;
              g.beginPath(); g.arc(fx + Math.cos(an) * cs / 28, fy + Math.sin(an) * cs / 28, cs / 36, 0, Math.PI * 2); g.fill();
            }
            g.fillStyle = '#f5d76e'; g.beginPath(); g.arc(fx, fy, cs / 50, 0, Math.PI * 2); g.fill(); g.fillStyle = b;
          }
        } else if (kind === 4) { // half-square triangle
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + cs, y); g.lineTo(x, y + cs); g.closePath(); g.fill();
        }
        g.restore();
        // seams + stitches
        g.strokeStyle = 'rgba(60,40,30,0.35)'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, cs - 3, cs - 3);
        g.strokeStyle = 'rgba(255,248,235,0.75)'; g.lineWidth = 1.6; g.setLineDash([7, 6]);
        g.strokeRect(x + 9, y + 9, cs - 18, cs - 18);
        g.setLineDash([]);
      }
    }
    // soft fabric noise
    const img = g.getImageData(0, 0, S, S); const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const k = 0.93 + Math.random() * 0.1;
      d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    }
    g.putImageData(img, 0, 0);
    return finish(c, { repeat: false });
  });
}

// Round braided rug: concentric rings of three-strand braid.
export function rugTexture() {
  return cached('rug', () => {
    const S = 1024;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    const cols = [[226, 104, 82], [240, 184, 96], [72, 176, 172], [246, 232, 200], [242, 150, 130], [140, 190, 146], [248, 210, 120]];
    const ringW = 0.065; // in normalised radius
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = x / S * 2 - 1, dy = y / S * 2 - 1;
        const r = Math.hypot(dx, dy);
        const i = (y * S + x) * 4;
        if (r > 1) { d[i + 3] = 0; continue; }
        const ring = Math.floor(r / ringW);
        const fr = (r / ringW) - ring;
        const theta = Math.atan2(dy, dx);
        const circ = Math.max(1, Math.round((ring + 0.5) * ringW * Math.PI * 2 / 0.022));
        const ph = theta / (Math.PI * 2) * circ;
        // braid: chevrons alternating across the ring width
        const strand = Math.abs(((ph + (fr - 0.5) * 1.6 * (Math.floor(ph * 2) % 2 ? 1 : -1)) % 1 + 1) % 1 - 0.5) * 2;
        const shade = 0.62 + 0.38 * Math.sin(Math.min(1, Math.max(0, fr)) * Math.PI) * (0.75 + 0.25 * strand);
        const col = cols[(ring * 3 + (ring > 7 ? 1 : 0)) % cols.length];
        const n = 0.92 + Math.random() * 0.12;
        d[i] = col[0] * shade * n; d[i + 1] = col[1] * shade * n; d[i + 2] = col[2] * shade * n;
        d[i + 3] = r > 0.985 ? (1 - r) / 0.015 * 255 : 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c, { repeat: false });
  });
}

// Palm frond card: rachis down the middle (v), leaflets to both sides, transparent elsewhere.
export function frondTexture() {
  return cached('frond', () => {
    const W = 256, H = 1024;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    const rand = mulberry32(14);
    const cx = W / 2;
    for (let i = 0; i < 92; i++) {
      const t = i / 92;
      const y = H * (0.02 + t * 0.96);
      const len = W * 0.5 * Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.92 + 0.12) * (0.88 + rand() * 0.14);
      for (const side of [-1, 1]) {
        const ang = (0.4 + rand() * 0.1) * side;
        const ex = cx + Math.sin(ang) * len, ey = y + Math.cos(ang) * len * 0.9;
        // soft stylised gradient: deep green at the rachis/base → sunny yellow-green toward the tip
        const k = 0.9 + rand() * 0.18;
        const tt = Math.min(1, t * 1.1);
        const r0 = 46 + 100 * tt, g0 = 110 + 82 * tt, b0 = 50 + 22 * tt;
        const grd = g.createLinearGradient(cx, y, ex, ey);
        grd.addColorStop(0, `rgb(${r0 * 0.75 * k | 0},${g0 * 0.8 * k | 0},${b0 * 0.8 * k | 0})`);
        grd.addColorStop(1, `rgb(${Math.min(255, r0 * 1.15 * k) | 0},${Math.min(255, g0 * 1.08 * k) | 0},${b0 * k | 0})`);
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(cx, y - 3);
        g.quadraticCurveTo((cx + ex) / 2 + side * 4, (y + ey) / 2 - 6, ex, ey);
        g.quadraticCurveTo((cx + ex) / 2 - side * 2, (y + ey) / 2 + 4, cx, y + 5);
        g.fill();
      }
    }
    g.strokeStyle = '#8a8a46';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
    return finish(c, { repeat: false });
  });
}

export function barkTexture() {
  return cached('bark', () => {
    const W = 256, H = 512;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let y = 0; y < H; y++) {
      const ring = (y / H) * 18;
      const rf = ring - Math.floor(ring);
      for (let x = 0; x < W; x++) {
        const n = fbm(x / 18, y / 90, 3);
        const fib = sn(x / 2.5, y / 40) * 0.08;
        let k = 0.72 + 0.18 * n + fib;
        if (rf < 0.12) k *= 0.62 + rf * 2.5;
        const i = (y * W + x) * 4;
        d[i] = 168 * k; d[i + 1] = 152 * k; d[i + 2] = 130 * k; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c);
  });
}

// Light woven fabric (curtain, sheets, pillows). tone 0..255.
export function fabricTexture(key = 'fabric', tone = [240, 236, 226], weave = 0.06) {
  return cached(key, () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const w = ((x >> 1) + (y >> 1)) % 2 ? 1 : -1;
      const k = 1 + w * weave * 0.5 + (Math.random() - 0.5) * weave + sn(x / 30, y / 30) * 0.03;
      const i = (y * S + x) * 4;
      d[i] = tone[0] * k; d[i + 1] = tone[1] * k; d[i + 2] = tone[2] * k; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return finish(c);
  });
}

// Louvred shutter: frame + horizontal slats, weathered blue-grey paint over wood.
export function shutterTexture() {
  return cached('shutter', () => {
    const W = 256, H = 512;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = '#6f8a8c';
    g.fillRect(0, 0, W, H);
    const fw = 26;
    for (let y = fw; y < H - fw; y += 22) {
      const grd = g.createLinearGradient(0, y, 0, y + 22);
      grd.addColorStop(0, '#94aeae'); grd.addColorStop(0.7, '#6c8686'); grd.addColorStop(1, '#3e5252');
      g.fillStyle = grd;
      g.fillRect(fw, y, W - fw * 2, 22);
    }
    g.strokeStyle = '#4c6262'; g.lineWidth = 4; g.strokeRect(fw, fw, W - fw * 2, H - fw * 2);
    const img = g.getImageData(0, 0, W, H); const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const x = (i / 4) % W, y = (i / 4 / W) | 0;
      const peel = fbm(x / 26, y / 26, 3);
      if (peel > 0.28) { d[i] = d[i] * 0.55 + 70; d[i + 1] = d[i + 1] * 0.5 + 50; d[i + 2] = d[i + 2] * 0.45 + 30; }
      const k = 0.92 + Math.random() * 0.1;
      d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    }
    g.putImageData(img, 0, 0);
    return finish(c, { repeat: false });
  });
}

// Simple leaf card for bushes / hanging plants (one broad leaf per quadrant).
export function leafClusterTexture(key = 'leaves', base = [62, 118, 44]) {
  return cached(key, () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rand = mulberry32(key.length * 13 + 3);
    for (let i = 0; i < 26; i++) {
      const x = S * (0.15 + rand() * 0.7), y = S * (0.15 + rand() * 0.7);
      const ang = rand() * Math.PI * 2, L = S * (0.16 + rand() * 0.14), Wd = L * 0.42;
      const k = 0.7 + rand() * 0.45;
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      g.beginPath(); g.moveTo(0, 0);
      g.quadraticCurveTo(Wd, L * 0.45, 0, L);
      g.quadraticCurveTo(-Wd, L * 0.45, 0, 0);
      g.fill();
      g.strokeStyle = `rgba(20,40,10,0.35)`; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, L); g.stroke();
      g.restore();
    }
    return finish(c, { repeat: false });
  });
}

// Striped cotton (cushions, blanket, seat pad). cols: list of [r,g,b]; stripes run along u.
export function stripeTexture(key, cols, stripes = 8, weave = 0.08) {
  return cached(key, () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const col = cols[Math.floor((y / S) * stripes) % cols.length];
      for (let x = 0; x < S; x++) {
        const w = ((x >> 1) + (y >> 1)) % 2 ? 1 : -1;
        const k = 1 + w * weave * 0.5 + (Math.random() - 0.5) * weave + sn(x / 30, y / 30) * 0.03;
        const i = (y * S + x) * 4;
        d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c);
  });
}

// A small painted seascape for picture frames.
export function pictureTexture(key = 'picture', seed = 1) {
  return cached(key, () => {
    const W = 256, H = 192;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rand = mulberry32(seed);
    let grd = g.createLinearGradient(0, 0, 0, H * 0.55);
    grd.addColorStop(0, '#7ec8ec'); grd.addColorStop(1, '#f6e6c4');
    g.fillStyle = grd; g.fillRect(0, 0, W, H * 0.55);
    grd = g.createLinearGradient(0, H * 0.55, 0, H);
    grd.addColorStop(0, '#2fa8b8'); grd.addColorStop(0.6, '#62d0c4'); grd.addColorStop(1, '#f3dcae');
    g.fillStyle = grd; g.fillRect(0, H * 0.55, W, H * 0.45);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 4; i++) { const x = rand() * W, y = rand() * H * 0.3; g.beginPath(); g.ellipse(x, y + 12, 26 + rand() * 20, 8, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#5b8a54';
    g.beginPath(); g.moveTo(W * 0.62, H * 0.56); g.quadraticCurveTo(W * 0.75, H * 0.3, W * 0.9, H * 0.56); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const y = H * (0.62 + rand() * 0.25); g.beginPath(); g.moveTo(rand() * W, y); g.lineTo(rand() * W, y); g.stroke(); }
    return finish(c, { repeat: false });
  });
}

// ---------------- Stage 3: cozy interior textures ----------------

// Book atlas (1024 × 512). Top half: 16 spines, 64 px wide each (plain edges at x 0..6 for the covers).
// Bottom half: page edges (cream with fine lines) in x 0..512.
export const BOOK_ATLAS = { spines: 16, cell: 64, pageU: [0, 0.5], pageV: [0, 0.5] };
export function bookAtlasTexture() {
  return cached('bookAtlas', () => {
    const W = 1024, H = 512;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rand = mulberry32(61);
    const cols = ['#d9705c', '#3f9c98', '#e8b04f', '#efe2c4', '#7fb6c9', '#e8998a', '#8db892', '#2f6f86', '#c8584e', '#f1d27a', '#a8673f', '#5b7f5a', '#f4c7a8', '#41557a', '#d98f4e', '#b8cfa6'];
    for (let i = 0; i < 16; i++) {
      const x = i * 64;
      g.fillStyle = cols[i];
      g.fillRect(x, 0, 64, 256);
      const light = 'rgba(255,248,230,0.85)', dark = 'rgba(40,28,20,0.55)', gold = 'rgba(240,206,128,0.95)';
      const kind = i % 4;
      g.fillStyle = kind === 3 ? dark : gold;
      // bands near the top and bottom
      const bands = 1 + Math.floor(rand() * 2);
      for (let b = 0; b < bands; b++) { g.fillRect(x + 8, 18 + b * 9, 48, 4); g.fillRect(x + 8, 230 - b * 9, 48, 4); }
      // title label
      if (kind !== 1) {
        g.fillStyle = kind === 2 ? 'rgba(40,28,20,0.25)' : light;
        const ly = 70 + rand() * 40, lh = 50 + rand() * 50;
        g.fillRect(x + 14, ly, 36, lh);
        g.fillStyle = 'rgba(50,35,25,0.55)';
        for (let k = 0; k < 4; k++) g.fillRect(x + 22, ly + 10 + k * (lh - 20) / 4, 20, 3);
      } else {
        g.fillStyle = 'rgba(255,248,230,0.6)';
        for (let yy = 50; yy < 210; yy += 14) for (let xx = 0; xx < 3; xx++) { g.beginPath(); g.arc(x + 18 + xx * 14, yy + (xx % 2) * 7, 3, 0, Math.PI * 2); g.fill(); }
      }
      // soft rounded shading across the spine (plain edge strips stay flat colour)
      const grd = g.createLinearGradient(x, 0, x + 64, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.0)'); grd.addColorStop(0.12, 'rgba(0,0,0,0.12)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.10)'); grd.addColorStop(0.9, 'rgba(0,0,0,0.16)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x + 7, 0, 57, 256);
      g.fillStyle = cols[i]; g.fillRect(x, 0, 7, 256);
    }
    // pages
    g.fillStyle = '#f3e8d0'; g.fillRect(0, 256, 512, 256);
    for (let y = 256; y < 512; y += 3) { g.fillStyle = `rgba(150,120,90,${0.08 + rand() * 0.1})`; g.fillRect(0, y, 512, 1); }
    // a soft paper fill for the rest
    g.fillStyle = '#fbf6ea'; g.fillRect(512, 256, 512, 256);
    return finish(c, { repeat: false });
  });
}

// Braided rug: concentric soft braid in a muted cozy palette, with a fuzzy fibre look (alpha-free; the mesh is round).
export function braidedRugTexture() {
  return cached('braidRug', () => {
    const S = 1024;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    const cols = [[214, 132, 108], [232, 200, 150], [126, 170, 160], [242, 228, 204], [222, 160, 130], [168, 188, 150], [236, 210, 156], [104, 150, 156]];
    const ringW = 0.072;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = x / S * 2 - 1, dy = y / S * 2 - 1;
        const r = Math.min(1, Math.hypot(dx, dy));
        const ring = Math.floor(r / ringW);
        const fr = (r / ringW) - ring;
        const theta = Math.atan2(dy, dx);
        const circ = Math.max(1, Math.round((ring + 0.5) * ringW * Math.PI * 2 / 0.03));
        const ph = theta / (Math.PI * 2) * circ;
        const strand = Math.abs(((ph + (fr - 0.5) * 1.4 * (Math.floor(ph * 2) % 2 ? 1 : -1)) % 1 + 1) % 1 - 0.5) * 2;
        const shade = 0.78 + 0.22 * Math.sin(fr * Math.PI) * (0.7 + 0.3 * strand);
        // three-strand braids mix two colours: the ring's colour and its neighbour's
        const a = cols[(ring * 5) % cols.length], b = cols[(ring * 5 + 3) % cols.length];
        const mixK = strand > 0.62 ? 0.65 : 0.0;
        const n = 0.93 + Math.random() * 0.1 + sn(x / 3, y / 3) * 0.03;
        const i = (y * S + x) * 4;
        for (let ch = 0; ch < 3; ch++) d[i + ch] = (a[ch] * (1 - mixK) + b[ch] * mixK) * shade * n;
        d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c, { repeat: false });
  });
}

// Leaf cards with real silhouettes (alpha), soft gradient base → tip and a midrib.
// kind: 'monstera' | 'heart' | 'long' | 'round'
export function leafTexture(kind = 'heart', base = [70, 140, 70], tip = [140, 196, 110]) {
  return cached('leaf-' + kind + base.join() + tip.join(), () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rand = mulberry32(kind.length * 7 + base[0]);
    const grd = g.createLinearGradient(0, S, 0, 0);
    grd.addColorStop(0, `rgb(${base})`); grd.addColorStop(1, `rgb(${tip})`);
    g.fillStyle = grd;
    g.beginPath();
    if (kind === 'heart' || kind === 'monstera') {
      // stem at the bottom centre, tip at the top
      g.moveTo(S / 2, S * 0.86);
      g.bezierCurveTo(S * 0.02, S * 0.95, S * 0.0, S * 0.3, S / 2, S * 0.04);
      g.bezierCurveTo(S * 1.0, S * 0.3, S * 0.98, S * 0.95, S / 2, S * 0.86);
    } else if (kind === 'long') {
      g.moveTo(S / 2, S * 0.99);
      g.bezierCurveTo(S * 0.18, S * 0.75, S * 0.2, S * 0.25, S / 2, S * 0.01);
      g.bezierCurveTo(S * 0.8, S * 0.25, S * 0.82, S * 0.75, S / 2, S * 0.99);
    } else {
      g.ellipse(S / 2, S / 2, S * 0.4, S * 0.46, 0, 0, Math.PI * 2);
    }
    g.fill();
    if (kind === 'monstera') {
      // slits from the edge toward the midrib, and a few holes
      g.globalCompositeOperation = 'destination-out';
      // a few deep-ish slits from the edge (about 40% of the way in) and oval holes along the midrib
      for (const side of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const y0 = S * (0.72 - k * 0.15 + (rand() - 0.5) * 0.03);
          const edgeX = S / 2 + side * S * 0.52, innerX = S / 2 + side * S * (0.27 + rand() * 0.04);
          g.lineWidth = 5 + rand() * 3;
          g.beginPath();
          g.moveTo(edgeX, y0 - S * 0.05);
          g.quadraticCurveTo((edgeX + innerX) / 2, y0 - S * 0.01, innerX, y0 + S * 0.02);
          g.stroke();
          if (k < 3) { g.beginPath(); g.ellipse(S / 2 + side * S * 0.13, y0 + S * 0.065, 5, 10, side * 0.4, 0, Math.PI * 2); g.fill(); }
        }
      }
      g.globalCompositeOperation = 'source-over';
    }
    // midrib + veins (only where the leaf is)
    g.globalCompositeOperation = 'source-atop';
    g.strokeStyle = 'rgba(230,245,200,0.45)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(S / 2, S); g.lineTo(S / 2, S * 0.05); g.stroke();
    g.strokeStyle = 'rgba(20,50,20,0.18)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 9; k++) {
      const y = S * (0.15 + k * 0.08);
      for (const side of [-1, 1]) { g.beginPath(); g.moveTo(S / 2, y + 12); g.quadraticCurveTo(S / 2 + side * 40, y, S / 2 + side * 90, y - 16); g.stroke(); }
    }
    // soft light edge
    const rg = g.createRadialGradient(S / 2, S * 0.45, S * 0.1, S / 2, S * 0.45, S * 0.55);
    rg.addColorStop(0, 'rgba(255,255,220,0.0)'); rg.addColorStop(1, 'rgba(255,255,200,0.16)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    return finish(c, { repeat: false });
  });
}

// Clock face: cream dial, honey ring, soft dots for hours.
export function clockFaceTexture() {
  return cached('clockFace', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    g.fillStyle = '#c99a5e'; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fbf3e2'; g.beginPath(); g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2); g.fill();
    for (let h = 0; h < 12; h++) {
      const a = (h / 12) * Math.PI * 2;
      g.fillStyle = h % 3 === 0 ? '#e0705a' : '#6b5440';
      g.beginPath(); g.arc(S / 2 + Math.sin(a) * S * 0.35, S / 2 - Math.cos(a) * S * 0.35, h % 3 === 0 ? 7 : 4, 0, Math.PI * 2); g.fill();
    }
    return finish(c, { repeat: false });
  });
}

// Small paper things for the photo wall that look complete on their own (never empty "slots"):
// 'flower' (pressed flower on cream card), 'sketch' (a pencil drawing of the hut and a palm), 'postcard' (sea + sun).
export function paperTexture(kind) {
  return cached('paper-' + kind, () => {
    const W = 192, H = 240;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rand = mulberry32(kind.length * 31);
    g.fillStyle = kind === 'sketch' ? '#fbf7ee' : '#f6eedb';
    g.fillRect(0, 0, W, H);
    if (kind === 'flower') {
      g.strokeStyle = '#6f9a5a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(W / 2, H * 0.9); g.quadraticCurveTo(W * 0.42, H * 0.6, W / 2, H * 0.32); g.stroke();
      for (const [x, y, a] of [[0.4, 0.68, -0.8], [0.6, 0.56, 0.7], [0.42, 0.48, -0.6]]) {
        g.save(); g.translate(W * x, H * y); g.rotate(a); g.fillStyle = '#86b06a';
        g.beginPath(); g.ellipse(0, 0, 16, 6, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        g.fillStyle = p % 2 ? '#f0a08a' : '#f4b8a0';
        g.beginPath(); g.ellipse(W / 2 + Math.cos(a) * 16, H * 0.28 + Math.sin(a) * 16, 15, 9, a, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#f2c85a'; g.beginPath(); g.arc(W / 2, H * 0.28, 9, 0, Math.PI * 2); g.fill();
    } else if (kind === 'sketch') {
      g.strokeStyle = 'rgba(70,60,55,0.75)'; g.lineWidth = 1.6; g.lineJoin = 'round';
      const line = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + (rand() - 0.5), y + (rand() - 0.5)) : g.moveTo(x, y))); g.stroke(); };
      line([[30, 170], [162, 170]]);                         // ground
      line([[60, 170], [60, 120], [130, 120], [130, 170]]);  // hut walls
      line([[48, 124], [95, 88], [142, 124]]);               // roof
      line([[100, 170], [100, 140], [116, 140], [116, 170]]);// door
      line([[70, 132], [88, 132], [88, 148], [70, 148], [70, 132]]);
      line([[160, 170], [156, 120], [150, 80]]);             // palm trunk
      for (let k = 0; k < 5; k++) { const a = -2.6 + k * 0.6; line([[150, 80], [150 + Math.cos(a) * 28, 80 + Math.sin(a) * 18 + 10]]); }
      g.strokeStyle = 'rgba(80,150,170,0.6)';
      for (let k = 0; k < 3; k++) line([[24 + k * 10, 190 + k * 8], [170 - k * 12, 190 + k * 8]]);
      g.fillStyle = 'rgba(240,170,90,0.55)'; g.beginPath(); g.arc(40, 50, 14, 0, Math.PI * 2); g.fill();
    } else if (kind === 'leaf') {
      // a pressed fern frond
      g.strokeStyle = '#5e8f5a'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(W / 2, H * 0.92); g.quadraticCurveTo(W * 0.46, H * 0.5, W * 0.54, H * 0.1); g.stroke();
      for (let k = 0; k < 13; k++) {
        const t = k / 13, y = H * (0.86 - t * 0.74), x = W * (0.49 + t * 0.04), L = 46 * (1 - t * 0.7);
        for (const side of [-1, 1]) {
          g.save(); g.translate(x, y); g.rotate(side * (1.1 - t * 0.3) - 0.2 * side);
          g.fillStyle = k % 2 ? '#7fae6e' : '#6f9f62';
          g.beginPath(); g.ellipse(0, -L / 2, 6 * (1 - t * 0.4), L / 2, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
      }
    } else if (kind === 'shell') {
      // a little watercolour scallop shell
      g.fillStyle = 'rgba(240,170,140,0.85)';
      g.beginPath(); g.moveTo(W / 2, H * 0.72);
      for (let k = 0; k <= 9; k++) { const a = Math.PI * (0.1 + 0.8 * k / 9); g.lineTo(W / 2 - Math.cos(a) * 62, H * 0.62 - Math.sin(a) * 80 - (k % 2) * 6); }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(190,110,90,0.7)'; g.lineWidth = 1.8;
      for (let k = 1; k < 9; k++) { const a = Math.PI * (0.1 + 0.8 * k / 9); g.beginPath(); g.moveTo(W / 2, H * 0.7); g.lineTo(W / 2 - Math.cos(a) * 58, H * 0.62 - Math.sin(a) * 74); g.stroke(); }
      g.fillStyle = 'rgba(236,150,120,0.9)'; g.fillRect(W / 2 - 14, H * 0.7, 28, 12);
    } else {
      const grd = g.createLinearGradient(0, 12, 0, H - 12);
      grd.addColorStop(0, '#f6c79a'); grd.addColorStop(0.45, '#f3dcb8'); grd.addColorStop(0.5, '#4fb3b5'); grd.addColorStop(1, '#2f8fa0');
      g.fillStyle = grd; g.fillRect(12, 12, W - 24, H - 24);
      g.fillStyle = '#fff1d0'; g.beginPath(); g.arc(W / 2, H * 0.44, 22, Math.PI, 0); g.fill();
      g.strokeStyle = 'rgba(255,240,210,0.6)'; g.lineWidth = 2;
      for (let k = 0; k < 6; k++) { const y = H * 0.55 + k * 12; g.beginPath(); g.moveTo(W * 0.3 + rand() * 20, y); g.lineTo(W * 0.7 - rand() * 20, y); g.stroke(); }
    }
    // paper grain
    const img = g.getImageData(0, 0, W, H); const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = 0.96 + Math.random() * 0.06; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    g.putImageData(img, 0, 0);
    return finish(c, { repeat: false });
  });
}

// Soft woven stripes for the bed runner rug, towels and the tea towel.
export function wovenTexture(key, cols, stripes = 10) {
  return cached(key, () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const col = cols[Math.floor((y / S) * stripes) % cols.length];
      for (let x = 0; x < S; x++) {
        const w = (((x >> 2) + (y >> 1)) % 2) ? 1.05 : 0.93;
        const k = w * (0.94 + Math.random() * 0.1) * (1 + sn(x / 20, y / 20) * 0.04);
        const i = (y * S + x) * 4;
        d[i] = col[0] * k; d[i + 1] = col[1] * k; d[i + 2] = col[2] * k; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return finish(c);
  });
}

// Thatch fringe: dense straw strands hanging from the top edge, ragged at the bottom (alpha), dark roots →
// sunny golden tips. u repeats along the roof; v = 1 at the top (fixed) … 0 at the ragged bottom.
export function thatchFringeTexture() {
  return cached('thatchFringe', () => {
    const W = 512, H = 256;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rand = mulberry32(77);
    g.clearRect(0, 0, W, H);
    // a solid band at the top so layers overlap without gaps
    const top = g.createLinearGradient(0, 0, 0, H * 0.45);
    top.addColorStop(0, '#6a5230'); top.addColorStop(1, '#a8834e');
    g.fillStyle = top; g.fillRect(0, 0, W, H * 0.45);
    for (let i = 0; i < 2600; i++) {
      const x = rand() * W;
      const len = H * (0.45 + rand() * 0.5);
      const k = 0.8 + rand() * 0.35;
      const grd = g.createLinearGradient(0, 0, 0, len);
      grd.addColorStop(0, `rgba(${110 * k | 0},${86 * k | 0},${52 * k | 0},1)`);
      grd.addColorStop(0.6, `rgba(${196 * k | 0},${158 * k | 0},${96 * k | 0},1)`);
      grd.addColorStop(1, `rgba(${Math.min(255, 236 * k) | 0},${Math.min(255, 200 * k) | 0},${128 * k | 0},1)`);
      g.strokeStyle = grd;
      g.lineWidth = 1.2 + rand() * 1.8;
      g.beginPath();
      g.moveTo(x, 0);
      const sway = (rand() - 0.5) * 14;
      g.quadraticCurveTo(x + sway * 0.4, len * 0.6, x + sway, len);
      g.stroke();
      // wrap horizontally so the texture tiles along the roof
      if (x < 16 || x > W - 16) {
        const xx = x < 16 ? x + W : x - W;
        g.beginPath(); g.moveTo(xx, 0); g.quadraticCurveTo(xx + sway * 0.4, len * 0.6, xx + sway, len); g.stroke();
      }
    }
    const t = finish(c);
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}
