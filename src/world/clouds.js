// Big, sculpted, fluffy cumulus clouds (anime-sky style): clusters of lumpy spheres with flat bottoms,
// shaded with a soft two-tone ramp (sunlit cream-white → cool lavender-blue shade), a bright silver rim when
// backlit, warm peach/pink at golden hour, moonlit blue-grey at night, and a soft fade into the horizon
// haze. One merged mesh, one draw, no fog, no shadows. Coverage follows the weather (clusters grow from or
// shrink into nothing in the vertex shader).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';
import { QUALITY, onQualityChange } from './quality.js';

const v3 = makeValue3(71);

function puff(r, seed, detail) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.16 * fbm3(v3, x * 1.6 + seed, y * 1.6, z * 1.6 - seed, 3) + 0.05 * v3(x * 5 + seed, y * 5, z * 5);
    p.setXYZ(i, x * k * r, y * k * r, z * k * r);
  }
  g.computeVertexNormals();
  return g;
}

const vert = /* glsl */ `
uniform float uCover, uTime;
attribute float aK;     // cluster threshold (0..1): visible when uCover > aK
attribute float aH;     // height within the cluster (0 flat base … 1 top)
attribute vec3 aC;      // cluster centre (for growing/shrinking)
varying vec3 vN, vW;
varying float vH;
void main() {
  float vis = smoothstep(aK, aK + 0.12, uCover);
  vec3 p = mix(aC, position, vis);
  // a slow, soft billow
  p += normal * sin(uTime * 0.05 + dot(position, vec3(0.01, 0.013, 0.008))) * 3.0 * vis;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vH = aH;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = /* glsl */ `
uniform vec3 uSunDir, uLit, uShade, uRim, uHaze, uWarm;
uniform float uHazeK;
varying vec3 vN, vW;
varying float vH;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndl = dot(n, uSunDir);
  // soft two-tone ramp, with a gentle second step for painterly form
  float lit = smoothstep(-0.12, 0.22, ndl) * 0.78 + smoothstep(0.45, 0.85, ndl) * 0.22;
  vec3 col = mix(uShade, uLit, lit);
  // underside darker and cooler; tops catch the warm light
  col *= mix(0.78, 1.0, smoothstep(0.0, 0.4, vH));
  col *= mix(0.9, 1.0, smoothstep(-0.6, 0.0, n.y)); // undersides of lobes a little deeper
  col += uWarm * smoothstep(0.4, 1.0, vH) * max(ndl, 0.0);
  // silver lining: thin bright edge when the sun is behind the cloud
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  col += uRim * fres * (0.25 + 1.6 * back);
  // forward scattering: the whole cloud glows a little when it sits near the sun
  col += uRim * pow(max(dot(-V, uSunDir), 0.0), 10.0) * 0.7;
  // fade into the horizon haze (low, far clouds melt into the sky)
  float elev = normalize(vW - cameraPosition).y;
  float haze = (1.0 - smoothstep(0.0, 0.09, elev)) * uHazeK;
  col = mix(col, uHaze, clamp(haze, 0.0, 0.92));
  gl_FragColor = vec4(col, 1.0);
}`;

export function createClouds() {
  // (rebuilt with fewer triangles on Low)
  function build(detail) {
    const rand = mulberry32(8080);
    const geos = [];
    const clusters = [];
    // A ring of towering cumulus around the horizon (more to the south, over the sea and the karsts), and
    // a few broad ones higher overhead.
    const N = 24;
    for (let i = 0; i < N; i++) {
      const overhead = i >= 20;
      const a = overhead ? rand() * Math.PI * 2 : (i / 20) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      // (inside the sky box, which is 2000 m from the camera)
      const d = overhead ? 520 + rand() * 450 : 1150 + rand() * 600;
      const size = overhead ? 110 + rand() * 50 : 150 + rand() * 130;
      const baseY = overhead ? 330 + rand() * 160 : 35 + rand() * 70;
      clusters.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, size, baseY, k: overhead ? 0.2 + rand() * 0.6 : rand() * 0.85, tall: overhead ? 0.3 : 0.8 + rand() * 0.7 });
    }
    for (const c of clusters) {
      const yaw = rand() * Math.PI;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const parts = []; // [x, y, z, r, sx, sy, sz, detail]
      const Lx = c.size * 2.6, Lz = c.size * 0.9;
      // one to three towers along the cloud's length; height profile = sum of soft bumps
      const towers = Array.from({ length: 1 + Math.floor(rand() * 2.4) }, () => [(rand() - 0.5) * 0.7, 0.6 + rand() * 0.6]);
      const prof = (t) => Math.min(1.3, towers.reduce((h, [tc, th]) => h + th * Math.exp(-((t - 0.5 - tc) ** 2) / 0.035), 0));
      // a flat, wide skirt along the base
      for (let j = 0; j < 6; j++) {
        const t = (j + 0.5) / 6;
        const r = c.size * (0.42 + rand() * 0.12) * (1 - Math.abs(t - 0.5) * 0.7);
        parts.push([(t - 0.5) * Lx * 0.95, r * 0.28, (rand() - 0.5) * Lz * 0.4, r, 1.25, 0.5, 1.0, detail]);
      }
      // the body: big lobes, tallest over the towers
      const n = 11 + Math.floor(rand() * 5);
      const lobes = [];
      for (let j = 0; j < n; j++) {
        const t = 0.06 + 0.88 * (j / (n - 1)) + (rand() - 0.5) * 0.05;
        const h = prof(t);
        const r = c.size * (0.2 + 0.3 * h + rand() * 0.08);
        const ly = r * 0.45 + h * c.size * 0.55 * c.tall;
        const lobe = [(t - 0.5) * Lx, ly, (rand() - 0.5) * Lz * 0.55, r, 1, 0.92, 1, detail];
        parts.push(lobe); lobes.push(lobe);
      }
      // cauliflower crowns: small puffs on the upper side of the bigger lobes
      for (const [lx, ly, lz, r] of lobes) {
        if (r < c.size * 0.3) continue;
        const k = 2 + Math.floor(rand() * 3);
        for (let q = 0; q < k; q++) {
          const th = rand() * Math.PI * 2, el = 0.35 + rand() * 0.9;
          const rr = r * (0.34 + rand() * 0.18);
          parts.push([lx + Math.cos(th) * Math.cos(el) * r * 0.78, ly + Math.sin(el) * r * 0.8, lz + Math.sin(th) * Math.cos(el) * r * 0.6, rr, 1, 1, 1, Math.max(1, detail - 1)]);
        }
      }
      const top = Math.max(...parts.map(([, y, , r, , sy]) => y + r * sy));
      for (const [lx, ly, lz, r, sx, sy, sz, det] of parts) {
        const g = puff(r, rand() * 50, det);
        const P = g.attributes.position;
        const H = new Float32Array(P.count), K = new Float32Array(P.count).fill(c.k), C = new Float32Array(P.count * 3);
        for (let i = 0; i < P.count; i++) {
          let x = P.getX(i) * sx + lx, y = P.getY(i) * sy + ly, z = P.getZ(i) * sz + lz;
          y = Math.max(y, 0); // flat base
          const wx = c.x + x * ca - z * sa, wz = c.z + x * sa + z * ca;
          P.setXYZ(i, wx, c.baseY + y, wz);
          H[i] = y / top;
          C[i * 3] = c.x; C[i * 3 + 1] = c.baseY + top * 0.3; C[i * 3 + 2] = c.z;
        }
        g.computeVertexNormals();
        g.setAttribute('aH', new THREE.BufferAttribute(H, 1));
        g.setAttribute('aK', new THREE.BufferAttribute(K, 1));
        g.setAttribute('aC', new THREE.BufferAttribute(C, 3));
        geos.push(g);
      }
    }
    // merge (all share attributes)
    let total = 0;
    for (const g of geos) total += g.index.count;
    const merged = new THREE.BufferGeometry();
    const attrs = ['position', 'normal', 'aH', 'aK', 'aC'];
    const sizes = { position: 3, normal: 3, aH: 1, aK: 1, aC: 3 };
    const vcount = geos.reduce((n, g) => n + g.attributes.position.count, 0);
    for (const a of attrs) merged.setAttribute(a, new THREE.BufferAttribute(new Float32Array(vcount * sizes[a]), sizes[a]));
    const idx = new Uint32Array(total);
    let vo = 0, io = 0;
    for (const g of geos) {
      for (const a of attrs) merged.attributes[a].array.set(g.attributes[a].array, vo * sizes[a]);
      const gi = g.index.array;
      for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
      vo += g.attributes.position.count; io += gi.length;
      g.dispose();
    }
    merged.setIndex(new THREE.BufferAttribute(idx, 1));
    merged.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    return merged;
  }

  const uniforms = {
    uTime: { value: 0 }, uCover: { value: 0.6 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.5, 0.55, 0.8) },
    uRim: { value: new THREE.Color(1, 1, 1) }, uHaze: { value: new THREE.Color(0.7, 0.8, 0.9) },
    uWarm: { value: new THREE.Color(0, 0, 0) }, uHazeK: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, fog: false });
  const mesh = new THREE.Mesh(build(QUALITY.level === 'low' ? 1 : 2), mat);
  onQualityChange(() => { mesh.geometry.dispose(); mesh.geometry = build(QUALITY.level === 'low' ? 1 : 2); });
  mesh.frustumCulled = false;
  mesh.renderOrder = 40; // after the island, before the sky dome fills the rest
  mesh.name = 'clouds';

  const day = { lit: new THREE.Color(), shade: new THREE.Color() };
  const tmp = new THREE.Color();
  return {
    mesh,
    uniforms,
    // S: sky.state; look: lookFor(); weather; horizon: linear rgb; camera
    update(t, S, look, weather, camera) {
      uniforms.uTime.value = t;
      mesh.position.set(camera.position.x, 0, camera.position.z);
      mesh.rotation.y = t * 0.0015; // a very slow drift around the sky
      const hz = S.horizon;
      const L = Math.max(1e-4, 0.2126 * hz[0] + 0.7152 * hz[1] + 0.0722 * hz[2]);
      const sunY = S.sunDir.y;
      const dayK = S.dayLevel;
      const golden = Math.max(0, Math.min(1, (0.32 - sunY) / 0.3)) * dayK;
      // key light: sun by day, moon by night
      uniforms.uSunDir.value.copy(sunY > -0.05 ? S.sunDir : S.moonDir.y > 0 ? S.moonDir : new THREE.Vector3(0.3, 0.8, 0.5).normalize());
      const B = L * 2.1; // clouds a touch brighter than the horizon sky
      day.lit.setRGB(1.0, 0.98, 0.95).lerp(tmp.setRGB(1.0, 0.78, 0.6), golden).multiplyScalar(B);
      day.shade.setRGB(0.6, 0.7, 1.0).lerp(tmp.setRGB(0.86, 0.62, 0.8), golden).multiplyScalar(B * (0.6 + 0.25 * golden));
      const night = 1 - dayK;
      // night: moonlit blue-grey, very dim (the exposure lifts it)
      // (absolute values: the night horizon is ~0.02–0.13; moonlit clouds sit a little above it, soft blue-grey)
      uniforms.uLit.value.copy(day.lit).lerp(tmp.setRGB(0.06, 0.075, 0.125), night);
      uniforms.uShade.value.copy(day.shade).lerp(tmp.setRGB(0.032, 0.042, 0.085), night);
      uniforms.uRim.value.setRGB(1.0, 0.9, 0.75).lerp(tmp.setRGB(1.0, 0.62, 0.32), golden).multiplyScalar(B * (0.55 + 0.9 * golden) * dayK);
      uniforms.uRim.value.lerp(tmp.setRGB(0.05, 0.06, 0.09), night);
      uniforms.uWarm.value.setRGB(1.0, 0.55, 0.45).multiplyScalar(B * 0.35 * golden);
      // overcast: greyer, flatter
      const grey = look.cloud;
      if (grey > 0) {
        const g = tmp.setRGB(0.78, 0.8, 0.84).multiplyScalar(B * 0.75);
        uniforms.uLit.value.lerp(g, grey * 0.8);
        uniforms.uShade.value.lerp(g.multiplyScalar(0.6), grey * 0.8);
        uniforms.uRim.value.multiplyScalar(1 - grey * 0.8);
      }
      uniforms.uHaze.value.setRGB(hz[0], hz[1], hz[2]);
      uniforms.uCover.value = weather === 'clear' ? 0.62 : weather === 'cloudy' ? 1.0 : 1.05;
    },
  };
}
