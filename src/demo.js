// Demo "photos": small painterly canvas drawings (a coffee cup, the sky, a flower, a shell on sand, a sunset,
// a sleeping cat, a bowl of noodles, rain on a window, …) so the photo wall and the monthly albums can be
// seen working before any real photo exists. Generated in memory from fixed seeds (nothing is stored but
// an on/off flag in photos.js); always kept apart from real photos and removable.
import { mulberry32 } from './world/noise.js';

const S = 400;

function blank() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  return c;
}
const lin = (g, x0, y0, x1, y1, stops) => {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([t, c]) => gr.addColorStop(t, c));
  return gr;
};
const rad = (g, x, y, r0, r1, stops) => {
  const gr = g.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([t, c]) => gr.addColorStop(t, c));
  return gr;
};
// an irregular, hand-drawn round shape
function blob(g, x, y, rx, ry, rand, wob = 0.08, rot = 0) {
  const n = 28, ph = rand() * 6.28, ph2 = rand() * 6.28;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob * (Math.sin(a * 3 + ph) * 0.6 + Math.sin(a * 5 + ph2) * 0.4);
    const px = Math.cos(a) * rx * k, py = Math.sin(a) * ry * k;
    const qx = x + px * Math.cos(rot) - py * Math.sin(rot), qy = y + px * Math.sin(rot) + py * Math.cos(rot);
    i ? g.lineTo(qx, qy) : g.moveTo(qx, qy);
  }
  g.closePath();
}
function fillBlob(g, x, y, rx, ry, color, rand, wob, rot) { blob(g, x, y, rx, ry, rand, wob, rot); g.fillStyle = color; g.fill(); }
// soft painterly dabs over an area (texture + colour variation)
function dabs(g, n, rand, area, colors, size = [6, 18], alpha = 0.12) {
  const [x0, y0, x1, y1] = area;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.5 + rand());
    fillBlob(g, x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0), size[0] + rand() * (size[1] - size[0]), (size[0] + rand() * (size[1] - size[0])) * 0.6, colors[Math.floor(rand() * colors.length)], rand, 0.2, rand() * 3);
  }
  g.globalAlpha = 1;
}
// soft warm "film" finish: light leak, vignette, paper grain
function finish(g, rand, warm = 0.5) {
  g.globalCompositeOperation = 'soft-light';
  g.fillStyle = rad(g, S * (0.2 + rand() * 0.6), S * 0.15, 10, S * 0.9, [[0, `rgba(255,${200 + 30 * warm},${150 + 40 * (1 - warm)},.55)`], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = rad(g, S / 2, S / 2, S * 0.35, S * 0.75, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(40,24,16,.28)']]);
  g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    d[i] += n + 4; d[i + 1] += n + 2; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];

// ---------------- the little scenes ----------------
const SCENES = {
  coffee(g, r) { // a latte on a wooden table, from above
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#c48a5a'], [1, '#8c5a36']]); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(70,40,20,${0.08 + r() * 0.08})`; g.fillRect(0, i * 46 + r() * 8, S, 2 + r() * 3); }
    dabs(g, 60, r, [0, 0, S, S], ['#d9a070', '#7a4a2a'], [10, 40], 0.08);
    const cx = 200 + (r() - 0.5) * 30, cy = 205;
    g.fillStyle = 'rgba(40,20,10,.25)'; blob(g, cx + 14, cy + 16, 128, 124, r, 0.02); g.fill();
    fillBlob(g, cx + 105, cy - 10, 36, 22, pick(r, ['#f3ece0', '#5ab4ae', '#e8846c']), r, 0.03, 0.4);
    fillBlob(g, cx, cy, 128, 124, '#f6efe4', r, 0.02);
    fillBlob(g, cx, cy, 98, 95, '#8a5432', r, 0.02);
    g.fillStyle = rad(g, cx, cy, 10, 96, [[0, '#e8c8a0'], [0.6, '#c08a5c'], [1, '#7a4a2a']]); blob(g, cx, cy, 92, 89, r, 0.02); g.fill();
    // a latte-art heart
    g.fillStyle = '#fbf1e2';
    g.beginPath(); g.moveTo(cx, cy + 44); g.bezierCurveTo(cx - 70, cy - 4, cx - 38, cy - 58, cx, cy - 22); g.bezierCurveTo(cx + 38, cy - 58, cx + 70, cy - 4, cx, cy + 44); g.fill();
    g.strokeStyle = '#c08a5c'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - 30); g.lineTo(cx, cy + 50); g.stroke();
    // a spoon and a biscuit
    fillBlob(g, 70, 330, 34, 24, '#e0b070', r, 0.1, 0.3); dabs(g, 12, r, [45, 315, 100, 345], ['#b07a40'], [2, 4], 0.5);
  },
  sky(g, r) { // big summer clouds
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#2f7fd8'], [0.6, '#6fb6ee'], [1, '#bfe4fa']]); g.fillRect(0, 0, S, S);
    for (let k = 0; k < 3; k++) {
      const cx = 60 + r() * 280, cy = 120 + k * 90 + r() * 40, w = 90 + r() * 80;
      for (let i = 0; i < 16; i++) {
        const x = cx + (r() - 0.5) * w * 1.6, y = cy - r() * w * 0.5, rr = w * (0.25 + r() * 0.3);
        g.fillStyle = rad(g, x - rr * 0.2, y - rr * 0.4, 2, rr, [[0, '#ffffff'], [0.7, '#f3f6fb'], [1, 'rgba(206,222,240,.9)']]);
        blob(g, x, y, rr, rr * 0.85, r, 0.06); g.fill();
      }
      g.fillStyle = 'rgba(160,186,214,.5)'; g.fillRect(cx - w, cy + w * 0.18, w * 2, 8);
    }
    if (r() < 0.6) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; const y = 70 + r() * 40; g.beginPath(); g.moveTo(30, y); g.lineTo(380, y - 50); g.stroke(); }
    // a few birds
    g.strokeStyle = '#2a3a50'; g.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) { const x = 250 + i * 30 + r() * 10, y = 60 + r() * 30; g.beginPath(); g.moveTo(x - 9, y); g.quadraticCurveTo(x - 4, y - 6, x, y); g.quadraticCurveTo(x + 4, y - 6, x + 9, y); g.stroke(); }
  },
  flower(g, r) { // a hibiscus close-up with leafy bokeh
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#2f6a3a'], [1, '#8cc060']]); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 24; i++) { g.fillStyle = `rgba(${200 + r() * 55},${230 + r() * 25},${150 + r() * 60},${0.08 + r() * 0.15})`; blob(g, r() * S, r() * S, 10 + r() * 40, 10 + r() * 40, r, 0.05); g.fill(); }
    const cx = 190 + r() * 30, cy = 200 + r() * 20, hue = pick(r, [['#f04a5a', '#ff8a8a', '#a01830'], ['#ff8fb8', '#ffd0e0', '#d0407a'], ['#ffb040', '#ffe08a', '#e06a10']]);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + r() * 0.2 - 1.2;
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.fillStyle = rad(g, 30, 0, 5, 125, [[0, hue[2]], [0.35, hue[0]], [1, hue[1]]]);
      blob(g, 70, 0, 78, 58, r, 0.1); g.fill();
      g.strokeStyle = 'rgba(120,10,30,.25)'; g.lineWidth = 1.5;
      for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(10, 0); g.quadraticCurveTo(70, k * 12, 140, k * 26); g.stroke(); }
      g.restore();
    }
    fillBlob(g, cx, cy, 16, 16, hue[2], r, 0.1);
    g.strokeStyle = '#f6d05a'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + 40, cy - 50, cx + 70, cy - 80); g.stroke();
    for (let i = 0; i < 12; i++) fillBlob(g, cx + 55 + r() * 30, cy - 70 - r() * 25, 4, 4, '#ffd84a', r, 0.1);
  },
  shell(g, r) { // a shell on wet sand with a lick of foam
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#ead2a8'], [1, '#d4b07c']]); g.fillRect(0, 0, S, S);
    dabs(g, 900, r, [0, 0, S, S], ['#c09a68', '#f6e2bc', '#b88a5a'], [1, 3], 0.35);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0); g.lineTo(S, 60 + r() * 30);
    for (let x = S; x >= 0; x -= 20) g.lineTo(x, 70 + Math.sin(x * 0.05 + r() * 6) * 14);
    g.fill();
    g.fillStyle = 'rgba(120,200,210,.35)'; g.fillRect(0, 0, S, 50);
    const cx = 200, cy = 230, w = 110 + r() * 20;
    g.fillStyle = 'rgba(90,60,30,.3)'; blob(g, cx + 12, cy + 18, w, w * 0.8, r, 0.02); g.fill();
    const tone = pick(r, [['#fbe8da', '#f2b8a0'], ['#fff3e6', '#e8c49a'], ['#ffe2ea', '#f0a0b0']]);
    g.save(); g.translate(cx, cy);
    g.beginPath(); g.moveTo(0, w * 0.75);
    for (let i = 0; i <= 20; i++) { const a = Math.PI + (i / 20) * Math.PI; g.lineTo(Math.cos(a) * w, Math.sin(a) * w * 0.9 + w * 0.15 + (i % 2) * 6); }
    g.closePath(); g.fillStyle = rad(g, 0, w * 0.6, 5, w * 1.2, [[0, tone[1]], [1, tone[0]]]); g.fill();
    g.strokeStyle = 'rgba(160,90,60,.45)'; g.lineWidth = 3;
    for (let i = 1; i < 10; i++) { const a = Math.PI + (i / 10) * Math.PI; g.beginPath(); g.moveTo(0, w * 0.72); g.lineTo(Math.cos(a) * w * 0.95, Math.sin(a) * w * 0.85 + w * 0.15); g.stroke(); }
    fillBlob(g, 0, w * 0.78, 24, 14, tone[1], r, 0.05);
    g.restore();
    if (r() < 0.6) fillBlob(g, 320, 330, 16, 10, '#f6d6c0', r, 0.1, 0.5);
  },
  sunset(g, r) { // sun into the sea, an island silhouette
    g.fillStyle = lin(g, 0, 0, 0, 240, [[0, '#3a3a7a'], [0.45, '#e86a6a'], [0.8, '#ffb060'], [1, '#ffe0a0']]); g.fillRect(0, 0, S, 240);
    const sx = 140 + r() * 120;
    g.fillStyle = rad(g, sx, 225, 5, 120, [[0, 'rgba(255,250,220,1)'], [0.25, 'rgba(255,220,140,.9)'], [1, 'rgba(255,160,90,0)']]); g.fillRect(0, 100, S, 140);
    fillBlob(g, sx, 228, 34, 34, '#fff4d0', r, 0.01);
    for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(255,${140 + i * 20},${120 + i * 10},.55)`; g.fillRect(20 + r() * 200, 60 + i * 34, 120 + r() * 160, 6 + r() * 6); }
    g.fillStyle = lin(g, 0, 238, 0, S, [[0, '#f09060'], [0.4, '#8a4a6a'], [1, '#2a2a5a']]); g.fillRect(0, 238, S, S - 238);
    for (let i = 0; i < 40; i++) { const y = 245 + i * 4 + r() * 3, w = (60 - i) * 1.2 * (0.6 + r()); g.fillStyle = `rgba(255,${220 - i * 2},${160 - i * 2},${0.6 - i * 0.012})`; g.fillRect(sx - w / 2 + (r() - 0.5) * 20, y, w, 2); }
    g.fillStyle = '#3a2a44'; g.beginPath(); g.moveTo(260, 240); g.quadraticCurveTo(300, 200, 330, 196); g.quadraticCurveTo(370, 205, 400, 240); g.fill();
    // a palm
    g.strokeStyle = '#2a1e30'; g.lineWidth = 6; g.beginPath(); g.moveTo(330, 240); g.quadraticCurveTo(320, 190, 342, 150); g.stroke();
    g.fillStyle = '#2a1e30';
    for (let k = 0; k < 6; k++) { const a = -2.8 + k * 0.65; g.save(); g.translate(342, 150); g.rotate(a); fillBlob(g, 32, 6, 34, 7, '#2a1e30', r, 0.05); g.restore(); }
  },
  cat(g, r) { // a sleeping cat curled on a blanket
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#f2e2c8'], [1, '#e0c49c']]); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(90,170,160,.35)' : 'rgba(240,140,110,.3)'; g.fillRect(0, i * 52, S, 26); }
    dabs(g, 120, r, [0, 0, S, S], ['#fff6e6', '#c8a47a'], [6, 20], 0.1);
    const fur = pick(r, [['#f0a050', '#c87028', '#fff0dc'], ['#7a7a82', '#4a4a52', '#e8e8ec'], ['#f4ece0', '#d8c8b0', '#ffffff']]);
    const cx = 200, cy = 220;
    g.fillStyle = 'rgba(80,50,30,.25)'; blob(g, cx + 10, cy + 22, 130, 92, r, 0.03); g.fill();
    fillBlob(g, cx, cy, 128, 90, fur[0], r, 0.04);
    for (let i = 0; i < 6; i++) { g.strokeStyle = fur[1]; g.globalAlpha = 0.5; g.lineWidth = 9; g.beginPath(); g.arc(cx + 10, cy + 10, 40 + i * 16, -2.6, -1.2); g.stroke(); }
    g.globalAlpha = 1;
    // tail wrapping round
    g.strokeStyle = fur[0]; g.lineWidth = 30; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + 110, cy + 30); g.quadraticCurveTo(cx + 40, cy + 110, cx - 70, cy + 70); g.stroke();
    g.strokeStyle = fur[1]; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 40, cy + 82); g.lineTo(cx - 70, cy + 70); g.stroke();
    // head tucked in
    const hx = cx - 62, hy = cy + 12;
    fillBlob(g, hx, hy, 56, 46, fur[0], r, 0.03);
    for (const s of [-1, 1]) { g.fillStyle = fur[0]; g.beginPath(); g.moveTo(hx + s * 40, hy - 26); g.lineTo(hx + s * 30, hy - 66); g.lineTo(hx + s * 8, hy - 40); g.fill(); g.fillStyle = '#f4a8a0'; g.beginPath(); g.moveTo(hx + s * 34, hy - 34); g.lineTo(hx + s * 29, hy - 56); g.lineTo(hx + s * 16, hy - 40); g.fill(); }
    fillBlob(g, hx, hy + 14, 26, 18, fur[2], r, 0.05);
    g.strokeStyle = '#3a2a24'; g.lineWidth = 3; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.arc(hx + s * 20, hy - 2, 9, 0.2, Math.PI - 0.2); g.stroke(); }
    fillBlob(g, hx, hy + 10, 5, 4, '#e07a7a', r, 0.05);
    g.strokeStyle = 'rgba(60,40,30,.6)'; g.lineWidth = 1.5;
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(hx + s * 14, hy + 14 + k * 4); g.lineTo(hx + s * 50, hy + 8 + k * 9); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = 'italic 26px Georgia, serif'; g.fillText('z', hx + 50, hy - 60); g.font = 'italic 18px Georgia, serif'; g.fillText('z', hx + 70, hy - 80);
  },
  noodles(g, r) { // a bowl of ramen from above
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#3a5a6a'], [1, '#22343e']]); g.fillRect(0, 0, S, S);
    dabs(g, 80, r, [0, 0, S, S], ['#4a7080', '#1a2a32'], [8, 30], 0.12);
    const cx = 200, cy = 200;
    fillBlob(g, cx + 10, cy + 14, 165, 160, 'rgba(0,0,0,.3)', r, 0.01);
    fillBlob(g, cx, cy, 165, 160, pick(r, ['#f2efe6', '#e8846c', '#58b4ae']), r, 0.01);
    g.strokeStyle = 'rgba(40,60,90,.55)'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, 150, 0, Math.PI * 2); g.stroke();
    g.fillStyle = rad(g, cx, cy, 10, 135, [[0, '#f6c878'], [1, '#d8903a']]); blob(g, cx, cy, 135, 132, r, 0.01); g.fill();
    g.strokeStyle = '#fff0b8'; g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < 26; i++) { g.beginPath(); const y = cy - 60 + r() * 120, x = cx - 100 + r() * 60; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.quadraticCurveTo(x + k * 22 + 11, y + (r() - 0.5) * 30, x + (k + 1) * 22, y + (r() - 0.5) * 10); g.stroke(); }
    // egg, chashu, nori, scallions
    fillBlob(g, cx + 55, cy - 50, 34, 28, '#fbf6ea', r, 0.05, 0.4); fillBlob(g, cx + 58, cy - 48, 17, 14, '#f2a020', r, 0.08);
    fillBlob(g, cx - 60, cy + 55, 40, 32, '#c27a5a', r, 0.08); g.strokeStyle = '#f0c0a0'; g.lineWidth = 3; g.beginPath(); g.arc(cx - 60, cy + 55, 22, 0, 5); g.stroke();
    g.fillStyle = '#1e2a22'; g.save(); g.translate(cx + 80, cy + 40); g.rotate(0.3); g.fillRect(-20, -45, 40, 90); g.restore();
    for (let i = 0; i < 18; i++) fillBlob(g, cx - 40 + r() * 80, cy - 30 + r() * 60, 6, 5, '#7cc04a', r, 0.2);
    g.strokeStyle = '#d8b070'; g.lineWidth = 7; g.beginPath(); g.moveTo(330, 40); g.lineTo(230, 230); g.stroke(); g.beginPath(); g.moveTo(370, 60); g.lineTo(250, 240); g.stroke();
  },
  rain(g, r) { // rain on a window, city lights blurred behind
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#5a6e8a'], [1, '#2a364a']]); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 30; i++) { const c = pick(r, ['255,200,120', '255,160,110', '160,200,255', '255,240,200']); g.fillStyle = rad(g, 0, 0, 0, 1, [[0, `rgba(${c},.55)`], [1, `rgba(${c},0)`]]); const x = r() * S, y = 160 + r() * 240, rr = 14 + r() * 30; g.save(); g.translate(x, y); g.scale(rr, rr); g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); }
    for (let i = 0; i < 160; i++) {
      const x = r() * S, y = r() * S, s = 2 + r() * 7;
      g.fillStyle = 'rgba(20,30,50,.35)'; blob(g, x + 1, y + 2, s, s * 1.15, r, 0.1); g.fill();
      g.fillStyle = 'rgba(220,235,255,.5)'; blob(g, x, y, s, s * 1.1, r, 0.1); g.fill();
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(x - s * 0.3, y - s * 0.35, s * 0.25, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(210,225,245,.35)'; g.lineWidth = 3;
    for (let i = 0; i < 10; i++) { const x = r() * S; g.beginPath(); g.moveTo(x, r() * 150); g.lineTo(x + (r() - 0.5) * 12, 250 + r() * 150); g.stroke(); }
    g.fillStyle = 'rgba(70,50,40,.8)'; g.fillRect(0, S - 26, S, 26);
    if (r() < 0.7) { fillBlob(g, 320, S - 36, 22, 16, '#f6ead0', r, 0.03); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(316, S - 80, 3, 30); }
  },
  leaf(g, r) { // a monstera leaf against a sunny wall with shadow
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#f6e6c8'], [1, '#e8c89a']]); g.fillRect(0, 0, S, S);
    const cx = 200, cy = 210;
    g.save(); g.translate(cx + 30, cy + 26); g.rotate(-0.4); g.fillStyle = 'rgba(120,80,50,.25)'; blob(g, 0, 0, 130, 110, r, 0.08); g.fill(); g.restore();
    g.save(); g.translate(cx, cy); g.rotate(-0.4 + (r() - 0.5) * 0.3);
    g.fillStyle = rad(g, -20, -20, 10, 160, [[0, '#5cae5a'], [1, '#2a7040']]); blob(g, 0, 0, 130, 110, r, 0.06); g.fill();
    g.fillStyle = '#f2dcb4';
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { g.save(); g.rotate(s * (0.45 + k * 0.5)); g.fillRect(40 + k * 4, -5, 100, 12); g.restore(); }
    g.strokeStyle = '#a8d880'; g.lineWidth = 4; g.beginPath(); g.moveTo(-140, 0); g.lineTo(120, 0); g.stroke();
    g.restore();
    g.strokeStyle = '#3a7a40'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx - 110, cy + 60); g.quadraticCurveTo(cx - 160, cy + 150, cx - 140, S); g.stroke();
  },
  lemon(g, r) { // lemons in a bowl on a striped cloth
    g.fillStyle = '#f4efe2'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(90,150,200,.35)'; g.fillRect(i * 44, 0, 12, S); }
    fillBlob(g, 210, 225, 150, 110, 'rgba(60,60,80,.2)', r, 0.02);
    fillBlob(g, 200, 210, 150, 108, pick(r, ['#58b4ae', '#f6ead0', '#e8846c']), r, 0.02);
    fillBlob(g, 200, 200, 128, 86, '#fbf6ea', r, 0.02);
    for (let i = 0; i < 5; i++) {
      const x = 130 + i * 35 + r() * 10, y = 190 + (i % 2) * 22, col = i === 2 ? '#8cc040' : '#f6d030';
      g.fillStyle = rad(g, x - 10, y - 12, 2, 40, [[0, '#fff6b0'], [0.5, col], [1, '#c89810']]); blob(g, x, y, 34, 26, r, 0.05, r()); g.fill();
    }
    fillBlob(g, 300, 330, 40, 40, '#f6d030', r, 0.02); fillBlob(g, 300, 330, 33, 33, '#fff2b0', r, 0.02);
    g.strokeStyle = '#f6d030'; g.lineWidth = 2; for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(300, 330); g.lineTo(300 + Math.cos(k * 0.785) * 30, 330 + Math.sin(k * 0.785) * 30); g.stroke(); }
  },
  books(g, r) { // a stack of books with a mug
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#eadbc2'], [1, '#d6bc94']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#b8875a'; g.fillRect(0, 300, S, 100);
    let y = 300;
    for (let i = 0; i < 5; i++) {
      const h = 22 + r() * 16, w = 200 + r() * 60, x = 100 + (r() - 0.5) * 30;
      g.fillStyle = pick(r, ['#e8846c', '#58b4ae', '#f2c45a', '#8cc0d8', '#f3b8a4', '#6a8a5a']); g.fillRect(x, y - h, w, h);
      g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + w - 8, y - h + 3, 6, h - 6);
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 20, y - h / 2 - 2, 60, 4);
      y -= h;
    }
    fillBlob(g, 320, 280, 30, 10, '#f6ead0', r, 0.02); g.fillStyle = '#f6ead0'; g.fillRect(290, 220, 60, 60);
    g.strokeStyle = '#f6ead0'; g.lineWidth = 8; g.beginPath(); g.arc(352, 250, 16, -1.4, 1.4); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(305 + k * 14, 210); g.bezierCurveTo(295 + k * 14, 180, 320 + k * 14, 170, 308 + k * 14, 140); g.stroke(); }
  },
  moon(g, r) { // a big moon over a dark sea
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#0e1838'], [0.6, '#24386a'], [1, '#3a5080']]); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,240,${0.3 + r() * 0.7})`; g.fillRect(r() * S, r() * 240, 1.5, 1.5); }
    const mx = 140 + r() * 120, my = 110;
    g.fillStyle = rad(g, mx, my, 30, 140, [[0, 'rgba(220,230,255,.5)'], [1, 'rgba(220,230,255,0)']]); g.fillRect(0, 0, S, 280);
    fillBlob(g, mx, my, 50, 50, '#f6f2e2', r, 0.01);
    for (let i = 0; i < 7; i++) fillBlob(g, mx + (r() - 0.5) * 60, my + (r() - 0.5) * 60, 4 + r() * 9, 4 + r() * 9, 'rgba(200,200,190,.5)', r, 0.1);
    g.fillStyle = '#1a2850'; g.fillRect(0, 260, S, 140);
    for (let i = 0; i < 26; i++) { const w = 60 - i * 1.8; g.fillStyle = `rgba(250,245,220,${0.7 - i * 0.025})`; g.fillRect(mx - w / 2 + (r() - 0.5) * 16, 266 + i * 5, w, 2); }
  },
  tea(g, r) { // a cup of tea by the window, steam rising
    g.fillStyle = lin(g, 0, 0, S, 0, [[0, '#9ad0e6'], [1, '#d8eef4']]); g.fillRect(0, 0, S, 260);
    g.fillStyle = '#f6efe2'; g.fillRect(0, 0, 18, 260); g.fillRect(190, 0, 14, 260); g.fillRect(0, 120, S, 10);
    g.fillStyle = '#d6a878'; g.fillRect(0, 260, S, 140);
    const cx = 200, cy = 300;
    fillBlob(g, cx, cy + 40, 110, 22, '#f6ead0', r, 0.02);
    g.fillStyle = pick(r, ['#58b4ae', '#e8846c', '#f2c45a', '#f6ead0']); g.beginPath(); g.moveTo(cx - 70, cy - 40); g.lineTo(cx + 70, cy - 40); g.quadraticCurveTo(cx + 70, cy + 40, cx, cy + 40); g.quadraticCurveTo(cx - 70, cy + 40, cx - 70, cy - 40); g.fill();
    g.strokeStyle = g.fillStyle; g.lineWidth = 12; g.beginPath(); g.arc(cx + 78, cy - 8, 20, -1.3, 1.3); g.stroke();
    fillBlob(g, cx, cy - 40, 70, 12, '#b86a2a', r, 0.01);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(cx - 25 + k * 25, cy - 55); g.bezierCurveTo(cx - 45 + k * 25, cy - 100, cx - 5 + k * 25, cy - 120, cx - 25 + k * 25, cy - 170); g.stroke(); }
  },
  icecream(g, r) { // an ice cream cone against a pink wall
    g.fillStyle = pick(r, ['#f8c8d4', '#c8e8f0', '#fbe4b0']); g.fillRect(0, 0, S, S);
    dabs(g, 50, r, [0, 0, S, S], ['#ffffff'], [10, 40], 0.1);
    const cx = 200;
    g.fillStyle = '#e0a860'; g.beginPath(); g.moveTo(cx - 60, 200); g.lineTo(cx + 60, 200); g.lineTo(cx, 370); g.fill();
    g.strokeStyle = '#b87a3a'; g.lineWidth = 3; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(cx + k * 20 - 30, 200); g.lineTo(cx + k * 6 + 20, 340); g.stroke(); }
    const cols = [pick(r, ['#ff9ab8', '#a8e0c0', '#fff0c0']), pick(r, ['#8a5432', '#f6d0e0', '#c0a8ff'])];
    fillBlob(g, cx, 190, 72, 50, cols[0], r, 0.1); fillBlob(g, cx + 5, 130, 58, 46, cols[1], r, 0.1);
    for (let i = 0; i < 16; i++) { g.fillStyle = pick(r, ['#ff6a8a', '#6ac0ff', '#ffe06a', '#8ae08a']); g.fillRect(cx - 40 + r() * 80, 110 + r() * 50, 8, 3); }
    fillBlob(g, cx + 10, 82, 14, 14, '#e8304a', r, 0.05);
  },
  path(g, r) { // footprints along the shore
    g.fillStyle = lin(g, 0, 0, S, S, [[0, '#f0d8a8'], [1, '#e2c088']]); g.fillRect(0, 0, S, S);
    dabs(g, 600, r, [0, 0, S, S], ['#c8a070', '#fff0d0'], [1, 3], 0.3);
    g.fillStyle = lin(g, 0, 0, 160, 0, [[0, '#3aa8c0'], [0.8, '#8ad8e0'], [1, 'rgba(255,255,255,.9)']]); g.beginPath(); g.moveTo(0, 0); g.lineTo(130, 0);
    for (let y = 0; y <= S; y += 20) g.lineTo(130 + Math.sin(y * 0.04 + r() * 3) * 18, y); g.lineTo(0, S); g.fill();
    for (let i = 0; i < 9; i++) { const y = 380 - i * 44, x = 250 + Math.sin(i * 0.6) * 30 + (i % 2) * 26; fillBlob(g, x, y, 11, 18, 'rgba(150,110,70,.45)', r, 0.1, 0.2); fillBlob(g, x, y - 22, 6, 5, 'rgba(150,110,70,.4)', r, 0.1); }
  },
  lamp(g, r) { // a warm lamp in a dark room
    g.fillStyle = '#2a1e1a'; g.fillRect(0, 0, S, S);
    g.fillStyle = rad(g, 200, 170, 10, 260, [[0, 'rgba(255,200,130,.9)'], [0.4, 'rgba(220,130,70,.35)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#f6e0b8'; g.beginPath(); g.moveTo(150, 120); g.lineTo(250, 120); g.lineTo(280, 200); g.lineTo(120, 200); g.fill();
    g.fillStyle = 'rgba(255,240,200,.9)'; g.fillRect(130, 195, 140, 8);
    g.fillStyle = pick(r, ['#58b4ae', '#e8846c', '#f2c45a']); fillBlob(g, 200, 260, 34, 50, g.fillStyle, r, 0.05);
    g.fillStyle = '#5a3a2a'; g.fillRect(0, 310, S, 90);
    fillBlob(g, 300, 300, 40, 10, '#f6ead0', r, 0.05);
  },
  cactus(g, r) { // a little cactus on a sill
    g.fillStyle = lin(g, 0, 0, 0, S, [[0, '#cfe8f0'], [1, '#f4ead8']]); g.fillRect(0, 0, S, S);
    g.fillStyle = '#e8d4b0'; g.fillRect(0, 300, S, 100);
    g.fillStyle = pick(r, ['#e8846c', '#f2c45a', '#58b4ae']); g.beginPath(); g.moveTo(140, 230); g.lineTo(260, 230); g.lineTo(245, 320); g.lineTo(155, 320); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(140, 230, 120, 14);
    fillBlob(g, 200, 160, 42, 80, '#5aa060', r, 0.04); fillBlob(g, 150, 150, 20, 36, '#5aa060', r, 0.06); fillBlob(g, 254, 130, 18, 32, '#5aa060', r, 0.06);
    g.strokeStyle = 'rgba(30,80,40,.5)'; g.lineWidth = 3; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(200 + k * 18, 90); g.lineTo(200 + k * 22, 230); g.stroke(); }
    if (r() < 0.8) { fillBlob(g, 200, 82, 14, 10, '#ff7a9a', r, 0.15); fillBlob(g, 200, 82, 5, 4, '#ffe080', r, 0.1); }
  },
};

const WALL_SET = ['coffee', 'sky', 'flower', 'shell', 'sunset', 'cat', 'noodles', 'rain'];
const MORE = Object.keys(SCENES).filter((k) => !WALL_SET.includes(k));

function paint(kind, seed) {
  const c = blank();
  const g = c.getContext('2d', { willReadFrequently: true });
  const r = mulberry32(seed);
  SCENES[kind](g, r);
  finish(g, r, 0.4 + r() * 0.4);
  return c;
}

let cache = null;
// The demo set relative to `now`: 8 photos for this month (on the wall) and three earlier months of albums.
// Returns [{ src (data URL), t (ms), demo: true, kind }]. Cached per month.
export function demoPhotos(now = new Date()) {
  const key = `${now.getFullYear()}-${now.getMonth()}`;
  if (cache && cache.key === key) return cache.list;
  const list = [];
  const add = (kind, seed, d) => list.push({ src: paint(kind, seed).toDataURL('image/jpeg', 0.86), t: d.getTime(), demo: true, kind });
  // this month: up to 8 earlier days (spread across the days so far; several on day 1 if it's early in the month)
  const today = now.getDate();
  WALL_SET.forEach((kind, i) => {
    const day = Math.max(1, Math.min(today, 1 + Math.round((i / 7) * Math.max(0, today - 1))));
    add(kind, 100 + i, new Date(now.getFullYear(), now.getMonth(), day, 12 + (i % 5), 10 * i));
  });
  // three past months: 12–20 photos each, a mix of all the little scenes
  const all = [...WALL_SET, ...MORE];
  const sizes = [17, 14, 12];
  for (let m = 1; m <= 3; m++) {
    const first = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const n = sizes[m - 1];
    const r = mulberry32(900 + m);
    const chosen = new Set();
    while (chosen.size < n) chosen.add(1 + Math.floor(r() * days));
    [...chosen].sort((a, b) => a - b).forEach((day, i) => add(all[(i * 5 + m * 3) % all.length], 1000 * m + i, new Date(first.getFullYear(), first.getMonth(), day, 9 + Math.floor(r() * 10), Math.floor(r() * 60))));
  }
  cache = { key, list };
  return list;
}
