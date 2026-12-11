// Flowering trees and shrubs for a lusher island (technique learned from the Night Garden reference, then
// reworked so the crowns don't read as "broccoli"): visibly branching trunks whose limbs reach out past the
// foliage; crowns built from many small leaf clumps — a shell of real leaf shapes with soft, rounded
// (spherical) normals around a dark core — in layered pads with sky gaps between them, drooping at the
// outer tips; lighter on top and darker underneath; flowers sit on the outer, sunlit side; a soft backlit
// glow when you look toward the sun, and world-space mottling in the shader. Three kinds: a flame tree
// (wide umbrella of layered pads, red-orange blossom over green), frangipani (forked candelabra branches
// ending in leaf rosettes with white-and-yellow or pink flowers) and hibiscus shrubs (many small clumps on
// spreading stems, big red flowers at the edges).
// Each variant is one merged geometry drawn as an InstancedMesh (gentle crown sway on the GPU).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUT, DECOR_CLEAR } from './layout.js';
import { mulberry32, makeValue3, fbm3 } from './noise.js';
import { toonify } from './toon.js';
import { QUALITY, onQualityChange } from './quality.js';

const v3 = makeValue3(404);
const UP = new THREE.Vector3(0, 1, 0);

function tint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  const c = new THREE.Color(color), n = g.attributes.position.count, own = g.attributes.color, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r * (own ? own.getX(i) : 1), c.g * (own ? own.getY(i) : 1), c.b * (own ? own.getZ(i) : 1)], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function limb(a, b, r0, r1, color, sides = 7) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(a.x, a.y, a.z);
  return tint(g, color);
}
// a knuckle where limbs meet (hides the seams)
const knot = (p, r, color) => tint(new THREE.SphereGeometry(r, 7, 5).translate(p.x, p.y, p.z), color);

// Triangle soup with position / normal / colour (leaves, petals).
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; }
  vert(p, n, c) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3();
// One leaf: base at `base`, pointing along `dir`, blade facing roughly `face`; folded along the midrib and
// bent down toward the tip (`droop`). `nrm` is the shading normal (soft, clump-round); colours base→tip.
function leaf(S, base, dir, face, len, wid, nrm, cBase, cTip, droop = 0.15) {
  _s.crossVectors(dir, face).normalize().multiplyScalar(wid / 2);
  _m.copy(base).addScaledVector(dir, len * 0.45).addScaledVector(face, len * 0.06).y -= droop * len * 0.15;
  _t.copy(base).addScaledVector(dir, len).y -= droop * len * 0.55;
  const L = _a.copy(_m).sub(_s), R = _b.copy(_m).add(_s);
  const cm = cBase.clone().lerp(cTip, 0.5);
  S.vert(base, nrm, cBase); S.vert(L, nrm, cm); S.vert(_m, nrm, cm);
  S.vert(base, nrm, cBase); S.vert(_m, nrm, cm); S.vert(R, nrm, cm);
  S.vert(L, nrm, cm); S.vert(_t, nrm, cTip); S.vert(_m, nrm, cm);
  S.vert(_m, nrm, cm); S.vert(_t, nrm, cTip); S.vert(R, nrm, cm);
}
// A five-petal flower facing `up` at p.
function flower(S, p, up, size, color, centre) {
  const u = up.clone().normalize();
  const t1 = new THREE.Vector3().crossVectors(u, Math.abs(u.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
  const t2 = new THREE.Vector3().crossVectors(u, t1);
  const col = new THREE.Color(color), cen = new THREE.Color(centre), edge = col.clone().multiplyScalar(1.08);
  const rot = (p.x * 12.9898 + p.z * 78.233 + p.y * 37.719) % 6.283;
  for (let i = 0; i < 5; i++) {
    const a = rot + (i / 5) * Math.PI * 2, a1 = a - 0.42, a2 = a + 0.42;
    const dir = (ang, r) => p.clone().addScaledVector(t1, Math.cos(ang) * r).addScaledVector(t2, Math.sin(ang) * r).addScaledVector(u, r * 0.25);
    const tip = dir(a, size), l = dir(a1, size * 0.62), r = dir(a2, size * 0.62), c = p.clone().addScaledVector(u, size * 0.05);
    S.vert(c, u, cen); S.vert(l, u, col); S.vert(tip, u, edge);
    S.vert(c, u, cen); S.vert(tip, u, edge); S.vert(r, u, col);
  }
}
// A leaf clump: a shell of leaves on an ellipsoid round `c` (radii rx, ry, rz), soft round normals,
// lighter on top and darker underneath; plus a small dark core so you don't see straight through it.
// `colorAt(d)` → [base, tip] colours for a leaf at unit direction d.
function clump(S, cores, c, rx, ry, rz, n, len, wid, rand, colorAt, { droop = 0.2, core = 0.62 } = {}) {
  const d = new THREE.Vector3(), base = new THREE.Vector3(), dir = new THREE.Vector3(), face = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    // more leaves on top and round the sides than underneath
    const y = 1 - 2 * Math.pow(rand(), 0.75), r = Math.sqrt(Math.max(0, 1 - y * y)), a = rand() * Math.PI * 2;
    d.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const k = 0.78 + rand() * 0.3;
    base.set(c.x + d.x * rx * k, c.y + d.y * ry * k, c.z + d.z * rz * k);
    // mostly along the surface, tipped a little outward and down
    dir.set(rand() - 0.5, rand() - 0.65, rand() - 0.5);
    dir.addScaledVector(d, -dir.dot(d)).normalize().multiplyScalar(0.85).addScaledVector(d, 0.5).normalize();
    face.copy(d).add(_n.set(rand() - 0.5, 0.4, rand() - 0.5)).normalize();
    nrm.set(d.x / rx, d.y / ry, d.z / rz).normalize().lerp(UP, 0.12).normalize();
    const [cb, ct, lk = 1, wk = 1] = colorAt(d, rand);
    leaf(S, base, dir, face, len * lk * (0.75 + rand() * 0.5), wid * wk * (0.8 + rand() * 0.4), nrm, cb, ct, droop);
  }
  if (core > 0) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const w = 1 + 0.18 * v3(x * 2 + c.x, y * 2 + c.y, z * 2 + c.z); p.setXYZ(i, c.x + x * rx * core * w, c.y + y * ry * core * w, c.z + z * rz * core * w); }
    g.computeVertexNormals();
    const col = colorAt(_n.set(0, -0.3, 0), rand)[0].clone().multiplyScalar(0.55);
    cores.push(tint(g, col));
  }
}
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

function tree(kind, seed) {
  const rand = mulberry32(seed);
  const wood = [], cores = [];
  const soup = new Soup();
  const bark = kind === 'flame' ? 0x7a6a5a : kind === 'frangi' ? 0x9a8c7c : 0x6e5e4c;
  const tips = [];
  // branch: returns tips (with their direction)
  function grow(a, dir, len, rad, depth, spread, lift, drop = 0) {
    const b = a.clone().addScaledVector(dir, len);
    wood.push(limb(a, b, rad, rad * 0.78, bark, depth > 1 ? 8 : 6));
    if (depth > 0) wood.push(knot(b, rad * 0.8, bark));
    if (depth === 0) { tips.push({ p: b, d: dir.clone(), r: rad }); return; }
    const kids = depth >= 2 ? (rand() < 0.35 ? 3 : 2) : 2, base = rand() * 6.28;
    for (let k = 0; k < kids; k++) {
      const an = base + (k / kids) * 6.28 + (rand() - 0.5) * 0.9;
      const sp = spread + (rand() - 0.5) * 0.25;
      const d = dir.clone().multiplyScalar(Math.cos(sp)).add(new THREE.Vector3(Math.cos(an), lift, Math.sin(an)).normalize().multiplyScalar(Math.sin(sp)));
      d.y -= drop * (3 - depth) * 0.12; // outer twigs droop a little
      grow(b, d.normalize(), len * (0.66 + rand() * 0.16), rad * 0.7, depth - 1, spread, lift, drop);
    }
  }
  const green = (lo, hi) => (d, r) => {
    // lighter on top, darker underneath; a little variation per leaf
    const t = THREE.MathUtils.clamp(d.y * 0.5 + 0.5, 0, 1);
    const v = 0.9 + r() * 0.2;
    const c = lerpC(lo, hi, t).multiplyScalar(v);
    return [c.clone().multiplyScalar(0.78), c];
  };
  if (kind === 'flame') {
    // a short trunk forking into wide, low-angled limbs: an umbrella of layered pads
    const top = new THREE.Vector3(0, 1.45, 0);
    wood.push(limb(new THREE.Vector3(0, -0.1, 0), top, 0.24, 0.19, bark, 9), knot(top, 0.2, bark));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.28 + rand(); wood.push(limb(new THREE.Vector3(Math.cos(a) * 0.5, -0.05, Math.sin(a) * 0.5), new THREE.Vector3(Math.cos(a) * 0.08, 0.55, Math.sin(a) * 0.08), 0.07, 0.17, bark, 6)); }
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + rand() * 0.6, up = 0.55 + rand() * 0.35;
      grow(top, new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), 1.35 + rand() * 0.4, 0.16, 2, 0.75, 0.05, 1);
    }
    const BLOSSOM = [0xff4a26, 0xff6a2c, 0xff3a30, 0xff8a34];
    const leafG = green(0x2f7a2a, 0x74c046);
    for (const t of tips) {
      // a pad: a few flattened clumps spread round the tip, outer ones a little lower (drooping edge)
      const out = new THREE.Vector3(t.p.x, 0, t.p.z).normalize();
      const nC = 3 + Math.floor(rand() * 2);
      for (let k = 0; k < nC; k++) {
        const off = new THREE.Vector3((rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9).addScaledVector(out, rand() * 0.35);
        const c = t.p.clone().add(off);
        c.y += 0.12 - 0.18 * Math.max(0, off.dot(out)) + (rand() - 0.5) * 0.15;
        const rx = 0.45 + rand() * 0.32, ry = rx * (0.5 + rand() * 0.15);
        const bloom = rand() < 0.8;
        clump(soup, cores, c, rx, ry, rx * (0.85 + rand() * 0.3), Math.round(58 * rx / 0.5), 0.19, 0.08, rand, (d, r) => {
          // blossom covers the upper side; green below and in the gaps
          if (bloom && d.y > -0.05 + r() * 0.35 && r() < 0.82) { const c0 = new THREE.Color(BLOSSOM[Math.floor(r() * 4)]).multiplyScalar(0.9 + r() * 0.2); return [c0.clone().multiplyScalar(0.85), c0, 0.7, 1.9]; }
          return leafG(d, r);
        }, { droop: 0.35, core: 0.55 });
        // a few open flowers on the outer top
        for (let f = 0; f < 4; f++) {
          const a = rand() * 6.28, y = 0.2 + rand() * 0.8, r = Math.sqrt(1 - y * y);
          const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
          flower(soup, c.clone().add(new THREE.Vector3(d.x * rx, d.y * ry, d.z * rx).multiplyScalar(1.02)), d, 0.085, BLOSSOM[f % 4], 0xffd040);
        }
      }
    }
  } else if (kind === 'frangi') {
    // candelabra: a short trunk forking again and again into thick, blunt, upturned branches
    const top = new THREE.Vector3(0, 0.95, 0);
    wood.push(limb(new THREE.Vector3(0, -0.1, 0), top, 0.17, 0.14, bark, 8), knot(top, 0.15, bark));
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28 + rand(); wood.push(limb(new THREE.Vector3(Math.cos(a) * 0.32, -0.05, Math.sin(a) * 0.32), new THREE.Vector3(Math.cos(a) * 0.06, 0.4, Math.sin(a) * 0.06), 0.05, 0.12, bark, 6)); }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 6.28 + rand() * 0.8;
      grow(top, new THREE.Vector3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize(), 0.72 + rand() * 0.2, 0.115, 4, 0.48, 0.5);
    }
    const pink = seed % 2 === 0;
    const petal = pink ? 0xff9cc0 : 0xfff8ee, centre = pink ? 0xffd27a : 0xffcf3a;
    const cLeafB = new THREE.Color(0x3b7d34), cLeafT = new THREE.Color(0x86c45c);
    const leafG = green(0x2f6e2c, 0x78bc52);
    for (const t of tips) {
      // a soft tuft of leaves round the tip, under the rosette, so the crown has some body
      clump(soup, cores, t.p.clone().add(new THREE.Vector3(0, -0.02, 0)), 0.26, 0.17, 0.26, 26, 0.24, 0.09, rand, leafG, { droop: 0.4, core: 0 });
      // a rosette of long leaves radiating up and out from the branch tip, arching over
      const nL = 12 + Math.floor(rand() * 4);
      const nrmUp = new THREE.Vector3();
      for (let k = 0; k < nL; k++) {
        const a = (k / nL) * 6.28 + rand() * 0.4, el = 0.25 + rand() * 0.55;
        const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
        const face = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -0.3).normalize();
        nrmUp.copy(dir).multiplyScalar(0.5).add(UP).normalize();
        const v = 0.9 + rand() * 0.2;
        leaf(soup, t.p, dir, face, 0.4 + rand() * 0.18, 0.14 + rand() * 0.04, nrmUp, cLeafB.clone().multiplyScalar(v), cLeafT.clone().multiplyScalar(v), 0.45);
      }
      // a posy of flowers in the middle, facing up and out
      const nF = 7 + Math.floor(rand() * 5);
      for (let f = 0; f < nF; f++) {
        const a = rand() * 6.28, r = 0.03 + rand() * 0.12;
        const p = t.p.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1 + rand() * 0.1, Math.sin(a) * r));
        flower(soup, p, new THREE.Vector3(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7), 0.095 + rand() * 0.025, petal, centre);
      }
    }
  } else {
    // hibiscus shrub: spreading stems, each ending in small clumps; big flowers on the outside
    const FL = [0xff2f48, 0xff6a8a, 0xffa030][seed % 3];
    const leafG = green(0x24622a, 0x5fae44);
    const stems = 6;
    const centres = [];
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * 6.28 + rand() * 0.5, el = 0.75 + rand() * 0.5, len = 0.45 + rand() * 0.35;
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const b = d.clone().multiplyScalar(len);
      wood.push(limb(new THREE.Vector3(0, -0.05, 0), b, 0.035, 0.022, bark, 5));
      centres.push(b, b.clone().add(new THREE.Vector3(Math.cos(a) * 0.22, -0.1 + rand() * 0.15, Math.sin(a) * 0.22)));
    }
    centres.push(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, 0.62, 0));
    for (const c of centres) {
      const rx = 0.24 + rand() * 0.16;
      clump(soup, cores, c, rx, rx * 0.8, rx * (0.85 + rand() * 0.3), Math.round(34 * rx / 0.3), 0.13, 0.075, rand, leafG, { droop: 0.25, core: 0.6 });
      const nF = 1 + Math.floor(rand() * 3);
      for (let f = 0; f < nF; f++) {
        const a = rand() * 6.28, y = -0.1 + rand() * 0.9, r = Math.sqrt(1 - y * y);
        const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        flower(soup, c.clone().add(new THREE.Vector3(d.x * rx, d.y * rx * 0.8, d.z * rx).multiplyScalar(1.05)), d, 0.1 + rand() * 0.03, FL, 0xfff0a0);
      }
    }
  }
  const leaves = mergeGeometries([soup.geometry(), ...cores.map((g) => g.index ? g.toNonIndexed() : g)]);
  return { wood: mergeGeometries(wood), leaves };
}

// world-space detail in the shader (bark furrows / leafy mottling) + a gentle crown sway
function treeMaterial(shared, leafy) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: leafy ? 0.75 : 0.95, side: leafy ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uWind = shared.uWind;
    sh.uniforms.uSunDir = shared.uSunDir; sh.uniforms.uSunColor = shared.uSunColor;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nvarying vec3 vTW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
  float k = max(position.y - 1.0, 0.0);
  transformed.x += sin(uTime * 0.9 + ph) * 0.025 * k * uWind;
  transformed.z += sin(uTime * 0.7 + ph * 1.3) * 0.018 * k * uWind;
  ${leafy ? `// leaves flutter a little
  transformed += vec3(sin(uTime * 2.7 + position.x * 9.0 + position.z * 7.0 + ph), 0.6 * sin(uTime * 3.1 + position.y * 8.0), cos(uTime * 2.3 + position.z * 9.0 - ph)) * 0.012 * uWind * step(0.3, position.y);` : ''}
  vTW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
}`);
    const N3 = 'float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}';
    const code = leafy
      ? `float l1 = n3(vTW * 4.0), l2 = n3(vTW * 11.0), l3 = n3(vTW * 27.0);
float lf = l1 * 0.4 + l2 * 0.35 + l3 * 0.25;
// only the greens get mottled (the flowers keep their clean colour)
float green = smoothstep(0.05, 0.2, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
diffuseColor.rgb *= mix(1.0, 0.72 + 0.6 * lf, green);
diffuseColor.rgb += vec3(0.03, 0.06, 0.02) * smoothstep(0.62, 0.85, l2 * 0.6 + l3 * 0.4) * green;`
      : `vec3 bq = vTW * vec3(9.0, 1.4, 9.0);
float bb = n3(bq) * 0.6 + n3(bq * 2.4) * 0.4;
diffuseColor.rgb *= 0.6 + 0.6 * smoothstep(0.3, 0.62, bb);
float li = smoothstep(0.6, 0.8, n3(vTW * 1.4 + 3.0));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.85, 1.2, 0.9), li * 0.5);`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vTW;\nuniform vec3 uSunDir, uSunColor;\n${N3}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
    // leaves keep their soft, clump-round normal on both sides (no dark backs)
    if (leafy) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n#endif');
    // leaves glow softly when the sun shines through them toward you
    if (leafy) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 lsVd = normalize(vTW - cameraPosition);
  float lsBk = pow(max(dot(lsVd, uSunDir), 0.0), 4.0);
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * lsBk * 0.09 * smoothstep(-0.05, 0.2, uSunDir.y); }`);
  };
  m.customProgramCacheKey = () => 'ls-tree-' + (leafy ? 'leaf' : 'bark');
  return toonify(m, { rim: leafy ? 0.9 : 0.6 });
}

export function createTrees({ shared, collision, heightAt, palms = [] }) {
  const group = new THREE.Group();
  group.name = 'trees';
  const rand = mulberry32(99);
  const leafMat = treeMaterial(shared, true), barkMat = treeMaterial(shared, false);
  // where: on the green rise behind the hut and its sides, a few by the beach edges
  const SPOTS = [
    ['flame', -7.2, -8.6, 1.0], ['flame', 7.6, -6.4, 0.9], ['flame', 0.6, -12.2, 1.1],
    ['frangi', -3.6, -9.8, 1.0], ['frangi', 9.8, -1.2, 0.9], ['frangi', -9.6, -2.0, 1.0], ['frangi', 4.4, -11.0, 0.85], ['frangi', -11.4, 1.6, 0.8],
    ['shrub', -4.2, 3.0, 1.0], ['shrub', 4.4, 4.0, 1.1], ['shrub', -6.8, 0.4, 1.0], ['shrub', 6.6, -1.6, 1.0], ['shrub', 12.6, 2.6, 0.9],
    ['shrub', -2.6, -5.6, 1.1], ['shrub', 2.6, -5.8, 1.0], ['shrub', 10.6, 6.2, 0.8], ['shrub', -12.2, 4.6, 0.9]
  ];
  const kinds = { flame: [tree('flame', 7), tree('flame', 8)], frangi: [tree('frangi', 3), tree('frangi', 4)], shrub: [tree('shrub', 5), tree('shrub', 6), tree('shrub', 9)] };
  const spots = SPOTS.filter(([, x, z]) => {
    if (DECOR_CLEAR.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + 0.8)) return false;
    if (palms.some((p) => Math.hypot(x - p.x, z - p.z) < 1.4)) return false;
    // not on the hut, its porch and steps, or the path to the pier
    if (x > HUT.x - HUT.w / 2 - 0.6 && x < HUT.x + HUT.w / 2 + 0.6 && z > HUT.z - HUT.d / 2 - 0.6 && z < HUT.z + HUT.d / 2 + HUT.porchDepth + 1.2) return false;
    return heightAt(x, z) > 0.6;
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  for (const [name, variants] of Object.entries(kinds)) {
    variants.forEach((v, vi) => {
      const mine = spots.filter(([k], i) => k === name && i % variants.length === vi);
      if (!mine.length) return;
      const wood = new THREE.InstancedMesh(v.wood, barkMat, mine.length), leaf = new THREE.InstancedMesh(v.leaves, leafMat, mine.length);
      mine.forEach(([, x, z, s], i) => {
        const y = heightAt(x, z);
        e.set(0, rand() * 6.28, 0);
        m4.compose(pv.set(x, y, z), q.setFromEuler(e), sv.setScalar(s * (0.9 + rand() * 0.2)));
        wood.setMatrixAt(i, m4); leaf.setMatrixAt(i, m4);
        leaf.setColorAt(i, new THREE.Color().setHSL(0, 0, 0.92 + rand() * 0.16));
        if (name !== 'shrub') collision.addCircle({ x, z, r: 0.28 * s, bottom: y, top: y + 4 });
        else collision.addCircle({ x, z, r: 0.45 * s, bottom: y, top: y + 1.2 });
      });
      for (const im of [wood, leaf]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
    });
  }
  // Low: the crowns don't cast shadows (the shadow pass is the expensive part)
  const applyQuality = () => group.children.forEach((m) => { if (m.material === leafMat) m.castShadow = QUALITY.level !== 'low'; });
  applyQuality();
  onQualityChange(applyQuality);
  return { group };
}
