// Stylized sea: shallow turquoise near the island, foam rings at the shore, sparkles, fading to the horizon.
import * as THREE from 'three';
import { lighting } from './toon.js';
import { skyShared } from './sky.js';

export function createWater(scene) {
  const geo = new THREE.PlaneGeometry(240, 240, 160, 160);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uDeep: skyShared.deep,
    uShallow: skyShared.shallow,
    uHorizon: skyShared.horizon,
    uSunColor: lighting.uSunColor,
    uAmbient: lighting.uAmbient,
    uDotScale: lighting.uDotScale,
    uHalftone: lighting.uHalftone,
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      void main() {
        vec3 p = position;
        float r = length(p.xz);
        float amp = 0.05 * smoothstep(6.0, 10.0, r) * (1.0 - smoothstep(40.0, 80.0, r));
        p.y += (sin(p.x * 0.55 + uTime * 0.9) + sin(p.z * 0.7 - uTime * 1.1)) * amp;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDotScale, uHalftone;
      uniform vec3 uDeep, uShallow, uHorizon, uSunColor, uAmbient;
      varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 xz = vW.xz;
        float r = length(xz);
        float a = atan(xz.y, xz.x);
        // Same shoreline wobble as the island's sand.
        float edge = 5.24 * (1.0 + 0.06 * sin(3.0 * a) + 0.04 * sin(7.0 * a + 1.0));
        float d = r - edge;

        float shallow = 1.0 - smoothstep(0.0, 3.2, d);
        vec3 col = mix(uDeep, uShallow, shallow);
        col *= uAmbient * 0.75 + uSunColor * 0.5;

        float foam = 1.0 - smoothstep(0.1, 0.28, d);
        float ring = smoothstep(0.84, 0.92, sin(d * 4.0 - uTime * 1.3)) * (1.0 - smoothstep(0.5, 2.6, d));
        foam = max(foam, ring * 0.85);
        col = mix(col, vec3(1.0) * (uAmbient * 0.5 + uSunColor * 0.6), foam * 0.9);

        // Sparkles: tiny short dashes that blink on and off.
        vec2 g = xz * 1.6 + vec2(uTime * 0.12, uTime * 0.08);
        vec2 cell = floor(g), local = fract(g) - 0.5;
        float on = step(0.985, hash(cell + floor(uTime * 1.2 + hash(cell) * 3.0)));
        float dash = (1.0 - smoothstep(0.03, 0.05, abs(local.y))) * (1.0 - smoothstep(0.12, 0.16, abs(local.x)));
        col += on * dash * uSunColor * 0.8 * smoothstep(3.0, 6.0, d) * (1.0 - smoothstep(18.0, 35.0, r));

        vec2 p = gl_FragCoord.xy / uDotScale;
        p = vec2(p.x - p.y, p.x + p.y) * 0.7071;
        float dm = 1.0 - smoothstep(0.16, 0.22, length(fract(p) - 0.5));
        col *= 1.0 - dm * 0.12 * uHalftone * smoothstep(1.0, 4.0, d);

        col = mix(col, uHorizon, smoothstep(20.0, 70.0, r));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });

  const water = new THREE.Mesh(geo, mat);
  scene.add(water);
  return { uniforms };
}
