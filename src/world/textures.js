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
export function woodTexture({ key = 'wood', boards = 6, tone = [150, 110, 72], weather = 0.3, seed = 1, size = 512, gap = 0.012, vary = 1 } = {}) {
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
        let k = 0.9 + (0.045 * grain + 0.035 * fibre + 0.09 * blotch) * (0.4 + 0.6 * vary);
        // occasional knot
        const kn = sn(u * 6 + b * 5.1, v * 1.8 + b);
        if (kn > 0.86) k *= 0.72 + (1 - kn) * 2;
        // board edges: soft dark gap and slight bevel
        const edge = Math.min(v, 1 - v);
        let gapK = 1;
        if (edge < gap) gapK = 0.3;
        else if (edge < gap * 3) gapK = 0.8 + 0.2 * ((edge - gap) / (gap * 2));
        for (const jx of joints[b]) if (Math.abs(x - jx) < 1.5) gapK = Math.min(gapK, 0.4);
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
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0;
      const n = fbm(x / 40, y / 40, 3) * 0.12 + (rand() - 0.5) * 0.35;
      const k = 0.82 + n;
      d[i * 4] = 186 * k; d[i * 4 + 1] = 140 * k; d[i * 4 + 2] = 92 * k; d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(90,60,35,0.45)' : 'rgba(235,200,150,0.35)';
      const r = 0.6 + rand() * 1.8;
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
    for (let i = 0; i < 70; i++) {
      const t = i / 70;
      const y = H * (0.02 + t * 0.96);
      const len = W * 0.5 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.92 + 0.15) * (0.85 + rand() * 0.2);
      for (const side of [-1, 1]) {
        const ang = (0.42 + rand() * 0.12) * side;
        const ex = cx + Math.sin(ang) * len, ey = y + Math.cos(ang) * len * 0.9;
        const green = 0.75 + rand() * 0.35;
        const yel = rand() < 0.12 ? 1 : 0;
        const tipY = t > 0.75 ? (t - 0.75) * 2.2 : 0;
        g.fillStyle = yel ? `rgb(${160 * green | 0},${158 * green | 0},${70 * green | 0})` : `rgb(${(104 + 60 * tipY) * green | 0},${(156 + 10 * tipY) * green | 0},${58 * green | 0})`;
        g.beginPath();
        g.moveTo(cx, y - 3);
        g.quadraticCurveTo((cx + ex) / 2 + side * 4, (y + ey) / 2 - 6, ex, ey);
        g.quadraticCurveTo((cx + ex) / 2 - side * 2, (y + ey) / 2 + 4, cx, y + 5);
        g.fill();
        g.strokeStyle = 'rgba(30,50,15,0.35)';
        g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(cx, y); g.lineTo(ex, ey); g.stroke();
      }
    }
    g.strokeStyle = '#7a7a3e';
    g.lineWidth = 5;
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
