// Ocean, rain and wind made entirely in code (shaped noise) — no sound files, no licensing.

export class Ambience {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.weather = 'clear';
    this.level = 0.9;
  }

  // Must be called inside a tap: phones only allow sound after a user gesture.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('No Web Audio in this browser.');
    const ctx = (this.ctx = new AC());
    ctx.resume();

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    // Indoors the sea and rain sound muffled, as if through the walls.
    this.muffle = this._filter('lowpass', this.indoor ? 900 : 18000, 0.5);
    this.master.connect(this.muffle).connect(ctx.destination);
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.level, ctx.currentTime, 1.2);

    const brown = this._noise('brown');
    const white = this._noise('white');

    // Waves: deep rumble that swells and fades, plus a hiss as each wave washes in.
    const body = this._filter('lowpass', 450, 0.7);
    const bodyGain = ctx.createGain(); bodyGain.gain.value = 0.15;
    this._loop(brown).connect(body).connect(bodyGain).connect(this.master);
    const hiss = this._filter('bandpass', 2400, 0.5);
    const hissGain = ctx.createGain(); hissGain.gain.value = 0;
    this._loop(white).connect(hiss).connect(hissGain).connect(this.master);
    this.wave = { body, bodyGain, hissGain };

    // Rain: bright patter plus a soft body.
    const rainHi = this._filter('bandpass', 4200, 0.6);
    const rainLo = this._filter('lowpass', 900, 0.5);
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    this._loop(white).connect(rainHi).connect(this.rainGain);
    this._loop(brown).connect(rainLo).connect(this.rainGain);
    this.rainGain.connect(this.master);

    // Wind: slowly sweeping band of noise.
    const wind = this._filter('bandpass', 600, 1.4);
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this._loop(brown).connect(wind).connect(this.windGain).connect(this.master);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 260;
    lfo.connect(lfoAmt).connect(wind.frequency); lfo.start();

    this._nextWave();
    this.setWeather(this.weather);
  }

  _filter(type, freq, q) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }

  _noise(kind) {
    const ctx = this.ctx, len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; data[i] = last * 3.5; }
      else data[i] = w * 0.5;
    }
    return buf;
  }

  _loop(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.start(0, Math.random() * 3);
    return s;
  }

  _nextWave() {
    const ctx = this.ctx, t = ctx.currentTime;
    const period = 6 + Math.random() * 4, peak = 0.45 + Math.random() * 0.35;
    const { body, bodyGain, hissGain } = this.wave;
    const ramp = (param, points) => {
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      for (const [v, at] of points) param.linearRampToValueAtTime(v, t + at * period);
    };
    ramp(bodyGain.gain, [[peak, 0.4], [0.14, 1]]);
    ramp(body.frequency, [[1100, 0.4], [380, 1]]);
    ramp(hissGain.gain, [[0, 0.3], [0.12 * peak, 0.5], [0, 0.95]]);
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this._nextWave(), period * 1000);
  }

  setWeather(type) {
    this.weather = type;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(type === 'rain' ? 0.28 : 0, t, 1.5);
    this.windGain.gain.setTargetAtTime(type === 'snow' ? 0.3 : type === 'cloudy' ? 0.12 : type === 'rain' ? 0.1 : 0.04, t, 2);
  }

  setIndoor(on) {
    this.indoor = on;
    if (this.ctx) this.muffle.frequency.setTargetAtTime(on ? 900 : 18000, this.ctx.currentTime, 0.4);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.level, this.ctx.currentTime, 0.3);
  }

  // A soft sound for a month folding into its album: a papery rustle as the photos gather, then a gentle
  // two-note chime as the album settles on the shelf (`landIn` seconds from now).
  fold(landIn = 2.6) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    // rustle: band-passed noise, a few soft swells
    if (!this._white) this._white = this._noise('white');
    const n = ctx.createBufferSource();
    n.buffer = this._white;
    const bp = this._filter('bandpass', 2400, 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 4; i++) { g.gain.linearRampToValueAtTime(0.05 + 0.02 * (i % 2), t + 0.12 + i * 0.28); g.gain.linearRampToValueAtTime(0.012, t + 0.26 + i * 0.28); }
    g.gain.linearRampToValueAtTime(0, t + 1.5);
    n.connect(bp).connect(g).connect(out);
    n.start(t, Math.random() * 2, 1.6);
    // chime: two soft sine bells, a fifth apart
    for (const [f, dt] of [[880, 0], [1318.5, 0.14]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      og.gain.setValueAtTime(0, t + landIn + dt);
      og.gain.linearRampToValueAtTime(0.07, t + landIn + dt + 0.015);
      og.gain.exponentialRampToValueAtTime(0.0005, t + landIn + dt + 1.6);
      o.connect(og).connect(out);
      o.start(t + landIn + dt); o.stop(t + landIn + dt + 1.7);
    }
    setTimeout(() => out.disconnect(), (landIn + 2.5) * 1000);
  }

  // Pause everything when the app goes to the background.
  setPaused(p) {
    if (!this.ctx) return;
    if (p) { this.ctx.suspend(); clearTimeout(this._timer); }
    else { this.ctx.resume(); this._nextWave(); }
  }
}
