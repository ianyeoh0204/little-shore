// Rain and snow as light particles around the island.
import * as THREE from 'three';

const AREA = 26, TOP = 14;

export function createWeather(scene) {
  // Rain: short slanted lines
  const nRain = 700;
  const rainPos = new Float32Array(nRain * 6);
  const rainY = new Float32Array(nRain);
  const rainXZ = new Float32Array(nRain * 2);
  const reset = (i, y) => {
    rainXZ[i * 2] = (Math.random() - 0.5) * AREA;
    rainXZ[i * 2 + 1] = (Math.random() - 0.5) * AREA;
    rainY[i] = y ?? TOP;
  };
  for (let i = 0; i < nRain; i++) reset(i, Math.random() * TOP);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xd6e6ff, transparent: true, opacity: 0.6 }));
  rain.frustumCulled = false;
  scene.add(rain);

  // Snow: soft points drifting
  const nSnow = 600;
  const snowPos = new Float32Array(nSnow * 3);
  const snowPhase = new Float32Array(nSnow);
  for (let i = 0; i < nSnow; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * AREA;
    snowPos[i * 3 + 1] = Math.random() * TOP;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * AREA;
    snowPhase[i] = Math.random() * 6.28;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.1, transparent: true, opacity: 0.95, depthWrite: false }));
  snow.frustumCulled = false;
  scene.add(snow);

  let type = 'clear', enabled = true, t = 0;
  const apply = () => {
    rain.visible = enabled && type === 'rain';
    snow.visible = enabled && type === 'snow';
  };
  apply();

  return {
    setType(v) { type = v; apply(); },
    setEnabled(v) { enabled = v; apply(); },
    update(dt) {
      t += dt;
      if (rain.visible) {
        for (let i = 0; i < nRain; i++) {
          rainY[i] -= 16 * dt;
          if (rainY[i] < 0) reset(i);
          const x = rainXZ[i * 2], z = rainXZ[i * 2 + 1], y = rainY[i];
          rainPos.set([x, y, z, x + 0.06, y + 0.4, z], i * 6);
        }
        rainGeo.attributes.position.needsUpdate = true;
      }
      if (snow.visible) {
        for (let i = 0; i < nSnow; i++) {
          snowPos[i * 3 + 1] -= 1.0 * dt;
          snowPos[i * 3] += Math.sin(t * 0.8 + snowPhase[i]) * 0.3 * dt;
          if (snowPos[i * 3 + 1] < 0) {
            snowPos[i * 3] = (Math.random() - 0.5) * AREA;
            snowPos[i * 3 + 1] = TOP;
            snowPos[i * 3 + 2] = (Math.random() - 0.5) * AREA;
          }
        }
        snowGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
