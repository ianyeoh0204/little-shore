// Flowering trees and shrubs for a lusher island (technique learned from the Night Garden reference):
// branching trunks, canopies built from noised icosphere "blobs" with mottled vertex colour (lighter on
// top, darker underneath), petals sprinkled over the canopy, and world-space procedural detail in the
// shader (leafy mottling, bark furrows). Three kinds: a flame tree (red-orange blossom, umbrella crown),
// frangipani (white-and-yellow or pink flowers) and hibiscus shrubs with big red flowers.
// Each kind is one merged geometry drawn as an InstancedMesh (gentle crown sway on the GPU).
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
  const g = new THREE.CylinderGeometry(r1, r0, len, sides).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(a.x, a.y, a.z);
  return tint(g, color);
}
// a clump of foliage: lumpy, smooth, lighter on top and darker underneath, mottled
function foliage(r, seed, detail = 3) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = fbm3(v3, x * 1.5 + seed, y * 1.5, z * 1.5 - seed, 3), b = v3(x * 5 + seed * 2, y * 5 - seed, z * 5);
    const k = 1 + 0.22 * a + 0.07 * b;
    p.setXYZ(i, x * k * r, y * k * r * 0.82, z * k * r);
    const s = 0.55 + 0.45 * Math.max(-0.4, y) + 0.14 * b;
    col.set([Math.max(0.3, s), Math.max(0.3, s), Math.max(0.3, s)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g.toNonIndexed();
}
// recolour a foliage clump: green underneath, blossom colour on the sunlit top (flame trees)
function twoTone(g, low, high) {
  const lo = new THREE.Color(low), hi = new THREE.Color(high), c = new THREE.Color();
  const n = g.attributes.normal, col = g.attributes.color;
  for (let i = 0; i < n.count; i++) {
    const t = Math.min(1, Math.max(0, (n.getY(i) + 0.15) / 0.55));
    const k = col.getX(i);
    c.copy(lo).lerp(hi, t * t * (3 - 2 * t)).multiplyScalar(k);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
// a petal lying along +x, slightly cupped
function petal(len, wid, cup = 0.2) {
  const h = wid / 2, m = len * 0.45, c = cup * wid;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, m, c, h, m, c, -h, m, c, h, len, c * 0.3, 0, m, c, -h], 3));
  g.computeVertexNormals();
  return g;
}
function flower5(size, color, centre) {
  const parts = [];
  for (let i = 0; i < 5; i++) { const p = petal(size, size * 0.7, 0.3); p.rotateZ(0.35); p.rotateY((i / 5) * Math.PI * 2); parts.push(tint(p, color)); }
  parts.push(tint(new THREE.SphereGeometry(size * 0.18, 6, 4), centre));
  return mergeGeometries(parts);
}
// sprinkle flowers/petals over a canopy clump's upper surface
function sprinkle(list, cx, cy, cz, r, n, make, rand) {
  for (let j = 0; j < n; j++) {
    const th = rand() * Math.PI * 2, ph = Math.acos(rand() * 1.5 - 0.5), d = r * (0.95 + rand() * 0.12);
    const g = make(j).clone();
    const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(nx, ny, nz)));
    g.rotateY(rand() * 6.28);
    g.translate(cx + nx * d, cy + ny * d * 0.82, cz + nz * d);
    list.push(g);
  }
}

function tree(kind, seed) {
  const rand = mulberry32(seed);
  const wood = [], leaves = [];
  const bark = kind === 'flame' ? 0x7a6a5a : 0x8a7a68;
  const leafCol = kind === 'flame' ? 0x5aa83a : 0x4f9a44;
  const tips = [];
  function grow(a, dir, len, rad, depth) {
    const b = a.clone().addScaledVector(dir, len);
    wood.push(limb(a, b, rad, rad * 0.7, bark, depth > 1 ? 8 : 6));
    if (depth === 0) { tips.push(b); return; }
    const kids = depth >= 2 ? 3 : 2, base = rand() * 6.28;
    for (let k = 0; k < kids; k++) {
      const an = base + (k / kids) * 6.28 + (rand() - 0.5) * 0.7;
      const spread = kind === 'flame' ? 0.9 + rand() * 0.3 : 0.55 + rand() * 0.35; // flame trees spread wide and flat
      const d = dir.clone().multiplyScalar(Math.cos(spread)).add(new THREE.Vector3(Math.cos(an), 0.15, Math.sin(an)).multiplyScalar(Math.sin(spread))).normalize();
      grow(b, d, len * (0.68 + rand() * 0.14), rad * 0.66, depth - 1);
    }
  }
  const trunkH = kind === 'flame' ? 1.9 : kind === 'frangi' ? 1.3 : 0.25;
  grow(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3((rand() - 0.5) * 0.15, 1, (rand() - 0.5) * 0.15).normalize(), trunkH, kind === 'shrub' ? 0.05 : 0.2, kind === 'shrub' ? 2 : 3);
  // root flare
  if (kind !== 'shrub') for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.28 + rand(); wood.push(limb(new THREE.Vector3(Math.cos(a) * 0.45, -0.05, Math.sin(a) * 0.45), new THREE.Vector3(Math.cos(a) * 0.08, 0.5, Math.sin(a) * 0.08), 0.06, 0.15, bark, 6)); }
  // canopy clumps at the branch tips, flowers sprinkled over them
  const blossom = kind === 'flame'
    ? (j) => tint(petal(0.22, 0.14, 0.3), [0xff5a2a, 0xff7a30, 0xff3a3a, 0xffa040][j % 4])
    : kind === 'frangi'
      ? (j) => flower5(0.17, seed % 2 ? 0xfff6ea : 0xffb0c8, 0xffd040)
      : (j) => flower5(0.13, [0xff3a50, 0xff6a8a, 0xffb030][seed % 3], 0xfff0a0);
  for (const t of tips) {
    const r = kind === 'flame' ? 0.95 + rand() * 0.45 : kind === 'frangi' ? 0.6 + rand() * 0.3 : 0.38 + rand() * 0.15;
    leaves.push(kind === 'flame' ? twoTone(foliage(r, rand() * 20, 3), leafCol, [0xff5a2a, 0xff6e30, 0xff4a3a][tips.indexOf(t) % 3]) : tint(foliage(r, rand() * 20, kind === 'shrub' ? 2 : 3), leafCol));
    leaves[leaves.length - 1].translate(t.x, t.y + r * 0.35, t.z);
    sprinkle(leaves, t.x, t.y + r * 0.35, t.z, r, kind === 'flame' ? 34 : kind === 'frangi' ? 16 : 6, blossom, rand);
  }
  if (kind === 'flame') { // a broad flat crown on top
    const top = tips.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / tips.length);
    const r = 1.6;
    const f = twoTone(foliage(r, seed, 3), leafCol, 0xff6232);
    f.scale(1.3, 0.55, 1.3); f.translate(top.x, top.y + 0.6, top.z);
    leaves.push(f);
    sprinkle(leaves, top.x, top.y + 0.6, top.z, r * 1.25, 60, blossom, rand);
  }
  return { wood: mergeGeometries(wood), leaves: mergeGeometries(leaves.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; })) };
}

// world-space detail in the shader (bark furrows / leafy mottling) + a gentle crown sway
function treeMaterial(shared, leafy) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: leafy ? 0.75 : 0.95, side: leafy ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uWind = shared.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;\nvarying vec3 vTW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
  float k = max(position.y - 1.0, 0.0);
  transformed.x += sin(uTime * 0.9 + ph) * 0.025 * k * uWind;
  transformed.z += sin(uTime * 0.7 + ph * 1.3) * 0.018 * k * uWind;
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
      .replace('#include <common>', `#include <common>\nvarying vec3 vTW;\n${N3}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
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
