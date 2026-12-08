// Turns any photo into a comic panel: punchier colors, fewer tones, halftone dots, offset ink, ink border.

export function comicFilter(src, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const out = new Uint8ClampedArray(d.length);
  const levels = 5, step = 255 / (levels - 1);
  const spacing = Math.max(4, size / 85);
  const shift = Math.max(1, Math.round(size / 256));
  const k = Math.SQRT1_2 / spacing;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Slightly misaligned color plates, like cheap comic printing.
      let r = d[(y * size + Math.min(size - 1, x + shift)) * 4];
      let g = d[i + 1];
      let b = d[(y * size + Math.max(0, x - shift)) * 4 + 2];

      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * 1.35; g = l + (g - l) * 1.35; b = l + (b - l) * 1.35;
      r = Math.round(r / step) * step;
      g = Math.round(g / step) * step;
      b = Math.round(b / step) * step;

      const u = (x + y) * k, v = (x - y) * k;
      const fu = u - Math.floor(u) - 0.5, fv = v - Math.floor(v) - 0.5;
      const dark = 1 - l / 255;
      const rad = 0.55 * Math.sqrt(Math.max(0, dark - 0.12));
      if (fu * fu + fv * fv < rad * rad) { r *= 0.62; g *= 0.62; b *= 0.7; }

      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
  }
  ctx.putImageData(new ImageData(out, size, size), 0, 0);

  const lw = size * 0.025;
  ctx.lineWidth = lw;
  ctx.strokeStyle = '#1d1b2b';
  ctx.strokeRect(lw / 2, lw / 2, size - lw, size - lw);
  return c;
}

// A stand-in "photo" (a cup of tea on a table) so the polaroid isn't empty before the camera is used.
export function samplePhoto() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#f6c3b5'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#fbe2c8'; g.fillRect(330, 40, 140, 170);
  g.fillStyle = '#c98b5a'; g.fillRect(0, 330, s, s - 330);
  g.fillStyle = '#b07548'; g.fillRect(0, 330, s, 14);

  g.lineWidth = 8; g.strokeStyle = '#1d1b2b'; g.lineJoin = 'round';
  g.fillStyle = '#f3efe6';
  g.beginPath(); g.ellipse(250, 395, 150, 34, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#fff7ea';
  g.beginPath(); g.moveTo(150, 210); g.lineTo(350, 210); g.lineTo(330, 380); g.quadraticCurveTo(250, 405, 170, 380); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.arc(360, 285, 42, -1.2, 1.3); g.stroke();
  g.fillStyle = '#8a4f2a';
  g.beginPath(); g.ellipse(250, 212, 98, 20, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = '#fff7ea'; g.lineWidth = 9; g.lineCap = 'round';
  for (const x of [215, 255, 295]) {
    g.beginPath(); g.moveTo(x, 180); g.bezierCurveTo(x - 25, 150, x + 25, 120, x, 90); g.stroke();
  }
  return comicFilter(c);
}
