// Sky dome, stars, and the real sun/moon for Seoul. Sets the light for every comic material.
import * as THREE from 'three';
import SunCalc from 'suncalc';
import { lighting, glow } from './toon.js';

export const SEOUL = { lat: 37.5665, lng: 126.978 };

// Colors shared with the water and the photos.
export const skyShared = {
  deep: { value: new THREE.Color() },
  shallow: { value: new THREE.Color() },
  horizon: { value: new THREE.Color() },
  photoTint: new THREE.Color(1, 1, 1),
};

// Mood keyframes by sun altitude (degrees).
const KEYS = [
  { alt: -18, top: '#0a0f2c', hor: '#1b2450', sun: '#7d93d6', sunI: 0.45, amb: '#2b3460', deep: '#0c1838', shallow: '#1d4f6e' },
  { alt: -6, top: '#1d2559', hor: '#6c5a8e', sun: '#8f9ad8', sunI: 0.45, amb: '#4a4a7a', deep: '#1a2a55', shallow: '#2f6a85' },
  { alt: -1, top: '#3b4f8f', hor: '#f19a7b', sun: '#ffb08a', sunI: 0.6, amb: '#7a6a90', deep: '#2d4a7a', shallow: '#4f9aa8' },
  { alt: 6, top: '#5f9de0', hor: '#ffd1a1', sun: '#ffd2a0', sunI: 0.9, amb: '#9a9ac0', deep: '#2f7fb0', shallow: '#5fd0c8' },
  { alt: 25, top: '#4c95e6', hor: '#c4e6ff', sun: '#fff3df', sunI: 1.0, amb: '#a8bedf', deep: '#2a86c4', shallow: '#62e0d2' },
].map((k) => ({ ...k, top: new THREE.Color(k.top), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun), amb: new THREE.Color(k.amb), deep: new THREE.Color(k.deep), shallow: new THREE.Color(k.shallow) }));

const WEATHER_CLOUD = { clear: 0, cloudy: 0.55, rain: 0.85, snow: 0.7 };

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// SunCalc: azimuth measured from south, positive toward west. Scene: north = -z, east = +x.
function dirFrom(alt, az) {
  return new THREE.Vector3(-Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
}

function sample(altDeg) {
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  if (altDeg <= a.alt) b = a;
  else if (altDeg >= b.alt) a = b;
  else for (let i = 0; i < KEYS.length - 1; i++) if (altDeg >= KEYS[i].alt && altDeg <= KEYS[i + 1].alt) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const t = a === b ? 0 : (altDeg - a.alt) / (b.alt - a.alt);
  const mix = (k) => a[k].clone().lerp(b[k], t);
  return { top: mix('top'), hor: mix('hor'), sun: mix('sun').multiplyScalar(a.sunI + (b.sunI - a.sunI) * t), amb: mix('amb'), deep: mix('deep'), shallow: mix('shallow') };
}

export function createSky(scene) {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: skyShared.horizon,
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunDisc: { value: new THREE.Color('#fff2c4') },
    uSunVis: { value: 1 },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonVis: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uSunDir, uSunDisc, uMoonDir;
        uniform float uSunVis, uMoonVis;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
          float s = dot(d, normalize(uSunDir));
          col += uSunDisc * pow(max(s, 0.0), 48.0) * 0.35 * uSunVis;
          col = mix(col, uSunDisc, smoothstep(0.9965, 0.9975, s) * uSunVis);
          float m = dot(d, normalize(uMoonDir));
          col = mix(col, vec3(0.96, 0.95, 0.86), smoothstep(0.9986, 0.9991, m) * uMoonVis);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);

  // Stars
  const starPos = [];
  for (let i = 0; i < 700; i++) {
    const u = Math.random() * Math.PI * 2, v = 0.08 + Math.random() * 0.92;
    const r = 140, y = v * r, rr = Math.sqrt(r * r - y * y);
    starPos.push(Math.cos(u) * rr, y, Math.sin(u) * rr);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  const grayDay = new THREE.Color('#9aa3b0'), grayNight = new THREE.Color('#20242e');
  const warm = new THREE.Color('#ffb347');
  const nightLight = new THREE.Vector3(-0.35, 0.8, 0.45).normalize();

  return {
    update(date, weather, loc = SEOUL) {
      const sp = SunCalc.getPosition(date, loc.lat, loc.lng);
      const mp = SunCalc.getMoonPosition(date, loc.lat, loc.lng);
      const altDeg = THREE.MathUtils.radToDeg(sp.altitude);
      const night = smooth(2, -8, altDeg);
      const cloud = WEATHER_CLOUD[weather] ?? 0;
      const p = sample(altDeg);

      // Weather greys the sky and softens the sun.
      const gray = grayDay.clone().lerp(grayNight, night);
      p.top.lerp(gray, cloud * 0.85);
      p.hor.lerp(gray, cloud * 0.7);
      p.sun.multiplyScalar(1 - cloud * 0.55);
      p.amb.lerp(gray, cloud * 0.25).multiplyScalar(1 + cloud * 0.12);
      p.deep.lerp(gray.clone().multiplyScalar(0.6), cloud * 0.4);
      p.shallow.lerp(gray, cloud * 0.35);
      if (weather === 'snow') p.amb.lerp(new THREE.Color('#d8e2f0'), 0.25 * (1 - night));

      uniforms.uTop.value.copy(p.top);
      skyShared.horizon.value.copy(p.hor);
      skyShared.deep.value.copy(p.deep);
      skyShared.shallow.value.copy(p.shallow);

      const sunDir = dirFrom(sp.altitude, sp.azimuth);
      const moonDir = dirFrom(mp.altitude, mp.azimuth);
      uniforms.uSunDir.value.copy(sunDir);
      uniforms.uSunVis.value = (1 - cloud * 0.9) * smooth(-2, 1, altDeg);
      uniforms.uMoonDir.value.copy(moonDir);
      uniforms.uMoonVis.value = (1 - cloud * 0.9) * night * (mp.altitude > 0 ? 1 : 0);

      // Light direction: the sun by day (kept high enough to light the scene), a soft "moon" light by night.
      const dayLight = sunDir.clone();
      dayLight.y = Math.max(dayLight.y, 0.3);
      dayLight.normalize();
      const moonLight = mp.altitude > 0.17 ? moonDir.clone() : nightLight.clone();
      lighting.uSunDir.value.copy(dayLight.lerp(moonLight, night).normalize());
      lighting.uSunColor.value.copy(p.sun);
      lighting.uAmbient.value.copy(p.amb);

      glow.value.copy(warm).multiplyScalar(0.05 + night * 0.95 + cloud * 0.15 * (1 - night));
      starMat.opacity = night * (1 - cloud * 0.85);

      skyShared.photoTint.copy(p.amb).add(p.sun.clone().multiplyScalar(0.55));
      skyShared.photoTint.r = Math.min(1, skyShared.photoTint.r);
      skyShared.photoTint.g = Math.min(1, skyShared.photoTint.g);
      skyShared.photoTint.b = Math.min(1, skyShared.photoTint.b);

      const phase = altDeg > 6 ? 'day' : altDeg > -1 ? 'golden hour' : altDeg > -8 ? 'twilight' : 'night';
      return { altDeg, night, phase };
    },
  };
}
