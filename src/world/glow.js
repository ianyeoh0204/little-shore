// Soft glow halos: additive, camera-facing points with a round falloff, sized in world metres.
// Used around candle flames, lamp bulbs, porch lanterns and windows so lights read as warm and soft
// (bloom catches only the brightest cores). No lights are added; this is just light-coloured air.
import * as THREE from 'three';

let sprite = null;
export function glowSprite() {
  if (sprite) return sprite;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  // a smooth, mostly-faint falloff (gaussian core + long soft tail), zero at the edge
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
    const a = r >= 1 ? 0 : (0.6 * Math.exp(-r * r * 14) + 0.4 * Math.exp(-r * r * 4)) * (1 - r * r);
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * a);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  sprite = new THREE.CanvasTexture(c);
  return sprite;
}

const vert = /* glsl */ `
uniform float uScale, uTime, uFlicker;
attribute float aSize;
attribute float aSeed;
varying float vF;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float f = 1.0 + uFlicker * (0.12 * sin(uTime * 9.0 + aSeed * 37.0) * sin(uTime * 3.7 + aSeed * 11.0));
  vF = f;
  gl_PointSize = aSize * f * uScale / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
varying float vF;
void main() {
  float a = texture2D(uMap, gl_PointCoord).r;
  gl_FragColor = vec4(uColor * a * vF, 1.0);
}`;

// positions: Vector3[] (in the parent's space); size: metres (or an array per point)
export function createGlow(positions, { size = 0.25, color = new THREE.Color(1, 0.6, 0.3), flicker = 0 } = {}) {
  const n = positions.length;
  const pos = new Float32Array(n * 3), sizes = new Float32Array(n), seeds = new Float32Array(n);
  positions.forEach((p, i) => {
    pos.set([p.x, p.y, p.z], i * 3);
    sizes[i] = Array.isArray(size) ? size[i] : size;
    seeds[i] = Math.random();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const u = {
    uMap: { value: glowSprite() }, uColor: { value: color.clone() }, uScale: { value: 400 },
    uTime: { value: 0 }, uFlicker: { value: flicker },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.renderOrder = 12;
  pts.frustumCulled = false;
  const base = color.clone();
  return {
    points: pts,
    // intensity multiplies the base colour (linear HDR); viewportH × pixelRatio sets the metre → pixel scale
    update(t, intensity, viewportPx, fovDeg = 60) {
      u.uTime.value = t;
      u.uColor.value.copy(base).multiplyScalar(intensity);
      u.uScale.value = viewportPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
      pts.visible = intensity > 0.002;
    },
  };
}
