// Real Seoul sun → color grading for the painting, plus weather adjustments.
import SunCalc from 'suncalc';

export const SEOUL = { lat: 37.5665, lng: 126.978 };

// Grading keyframes by sun altitude (degrees). grade multiplies, lift adds (linear color).
const KEYS = [
  { alt: -18, grade: [0.2, 0.26, 0.46], lift: [0.01, 0.014, 0.04], sat: 0.55, night: 1 },
  { alt: -7, grade: [0.36, 0.36, 0.62], lift: [0.02, 0.015, 0.04], sat: 0.7, night: 0.85 },
  { alt: -1, grade: [0.8, 0.62, 0.78], lift: [0.02, 0.0, 0.02], sat: 0.9, night: 0.3 },
  { alt: 5, grade: [1.08, 0.95, 0.82], lift: [0.01, 0, 0], sat: 1.05, night: 0 },
  { alt: 15, grade: [1.03, 1.01, 0.98], lift: [0, 0, 0], sat: 1.08, night: 0 },
];

const WEATHER = {
  clear: { cloud: 0, rain: 0, snow: 0, wind: 1, sat: 1, grade: [1, 1, 1], lift: [0, 0, 0] },
  cloudy: { cloud: 0.6, rain: 0, snow: 0, wind: 1.3, sat: 0.75, grade: [0.86, 0.88, 0.92], lift: [0.01, 0.01, 0.015] },
  rain: { cloud: 0.85, rain: 1, snow: 0, wind: 2.2, sat: 0.6, grade: [0.66, 0.7, 0.8], lift: [0.005, 0.01, 0.02] },
  snow: { cloud: 0.6, rain: 0, snow: 1, wind: 1.6, sat: 0.7, grade: [0.9, 0.95, 1.05], lift: [0.04, 0.045, 0.055] },
};

const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

export function lookFor(date, weather = 'clear', loc = SEOUL) {
  const altDeg = (SunCalc.getPosition(date, loc.lat, loc.lng).altitude * 180) / Math.PI;
  let a = KEYS[0], b = KEYS[KEYS.length - 1], t = 0;
  if (altDeg <= a.alt) b = a;
  else if (altDeg >= b.alt) a = b;
  else for (let i = 0; i < KEYS.length - 1; i++) {
    if (altDeg >= KEYS[i].alt && altDeg <= KEYS[i + 1].alt) { a = KEYS[i]; b = KEYS[i + 1]; t = (altDeg - a.alt) / (b.alt - a.alt); break; }
  }
  const w = WEATHER[weather] ?? WEATHER.clear;
  const night = lerp(a.night, b.night, t);
  return {
    altDeg,
    night,
    grade: lerp3(a.grade, b.grade, t).map((v, i) => v * w.grade[i]),
    lift: lerp3(a.lift, b.lift, t).map((v, i) => v + w.lift[i] * (1 - night * 0.7)),
    sat: lerp(a.sat, b.sat, t) * w.sat,
    cloud: w.cloud,
    rain: w.rain,
    snow: w.snow,
    wind: w.wind,
    phase: altDeg > 6 ? 'day' : altDeg > -1 ? 'golden hour' : altDeg > -8 ? 'twilight' : 'night',
  };
}

// Sun and moon positions for the 3D sky. SunCalc azimuth is measured from south, positive toward west.
export function skyPositions(date, loc = SEOUL) {
  const s = SunCalc.getPosition(date, loc.lat, loc.lng);
  const m = SunCalc.getMoonPosition(date, loc.lat, loc.lng);
  const ill = SunCalc.getMoonIllumination(date);
  return {
    sun: { azimuth: s.azimuth, altitude: s.altitude },
    moon: { azimuth: m.azimuth, altitude: m.altitude },
    moonFraction: ill.fraction,
  };
}
