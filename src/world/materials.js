// Shared materials. Inside the hut the palette is light and warm: whitewashed cream boards, honey floor
// and beams, light furniture. Walls don't occlude image-based light, so interior materials don't use the
// sky environment: world.js gives them a warm "room" environment (registered here) whose strength
// follows the daylight coming in, plus the room's own window, bounce and lamp lights.
import * as THREE from 'three';
import { woodTexture, thatchTexture, shutterTexture, fabricTexture } from './textures.js';

// Interior materials: world.js assigns them the warm room environment and drives envMapIntensity.
export const interiorMaterials = new Set();
export function interior(mat) { interiorMaterials.add(mat); return mat; }
export const INTERIOR_ENV = 1;

let M = null;
export function getMaterials() {
  if (M) return M;
  const wood = (key, tex, opts = {}) => new THREE.MeshStandardMaterial({
    name: key,
    map: woodTexture({ key, ...tex }),
    bumpMap: woodTexture({ key, ...tex }),
    bumpScale: 1.2,
    roughness: 0.82,
    ...opts,
  });
  M = {
    // outside: weathered, sun-warmed wood
    siding: wood('siding', { boards: 6, tone: [196, 150, 102], weather: 0.18, seed: 2, vary: 0.6 }, { bumpScale: 0.6 }),
    trim: wood('trim', { boards: 4, tone: [164, 118, 78], weather: 0.18, seed: 4 }, { envMapIntensity: 0.8, bumpScale: 0.6 }),
    deck: wood('deck', { boards: 6, tone: [190, 152, 110], weather: 0.25, seed: 6, gap: 0.02 }),
    post: wood('post', { boards: 2, tone: [122, 96, 70], weather: 0.4, seed: 7 }),
    door: interior(wood('door', { boards: 5, tone: [214, 166, 112], weather: 0.1, seed: 12, soft: 0.6 }, { bumpScale: 0.6 })),
    thatch: new THREE.MeshStandardMaterial({ name: 'thatch', map: thatchTexture(), bumpMap: thatchTexture(), bumpScale: 3, roughness: 0.95 }),
    shutter: new THREE.MeshStandardMaterial({ name: 'shutter', map: shutterTexture(), roughness: 0.8 }),
    rope: new THREE.MeshStandardMaterial({ name: 'rope', color: 0xb49866, roughness: 1 }),
    // inside: cream boards, honey wood
    panel: interior(wood('panel', { boards: 8, tone: [246, 234, 210], weather: 0.0, seed: 3, gap: 0.006, vary: 0.25, soft: 0.45 }, { roughness: 0.85, bumpScale: 0.25 })),
    floor: interior(wood('floor', { boards: 6, tone: [228, 176, 112], weather: 0.0, seed: 5, vary: 0.45, soft: 0.5 }, { roughness: 0.7, bumpScale: 0.5 })),
    ceiling: interior(wood('ceiling', { boards: 7, tone: [236, 202, 152], weather: 0.0, seed: 8, vary: 0.4, soft: 0.5 }, { roughness: 0.8, bumpScale: 0.5 })),
    rafter: interior(wood('rafter', { boards: 5, tone: [184, 134, 84], weather: 0.05, seed: 9, soft: 0.55 }, { bumpScale: 0.6 })),
    beam: interior(wood('beam', { boards: 3, tone: [190, 136, 82], weather: 0.0, seed: 13, gap: 0.004, soft: 0.55 }, { roughness: 0.7, bumpScale: 0.6 })),
    furniture: interior(wood('furniture', { boards: 3, tone: [200, 142, 86], weather: 0.0, seed: 10, gap: 0.004, soft: 0.6 }, { roughness: 0.55, bumpScale: 0.5 })),
    furnitureLight: interior(wood('furnitureLight', { boards: 3, tone: [228, 190, 140], weather: 0.0, seed: 11, gap: 0.004, soft: 0.6 }, { roughness: 0.6, bumpScale: 0.5 })),
    white: interior(new THREE.MeshStandardMaterial({ name: 'white', color: 0xf4eee2, roughness: 0.8 })),
    linen: interior(new THREE.MeshStandardMaterial({ name: 'linen', map: fabricTexture('linen', [244, 238, 224]), roughness: 0.95 })),
    metal: interior(new THREE.MeshStandardMaterial({ name: 'metal', color: 0x4a423a, roughness: 0.45, metalness: 0.8 })),
  };
  return M;
}

// Foliage lighting for double-sided leaf cards: both sides use the front normal (so a leaf seen from
// below isn't black), plus soft translucency — sunlight glowing through leaves you look up into.
// `sun` = shared uniforms { uSunDir, uSunColor } (or null for indoor plants: normals only).
export const INDOOR_PLANT_LIFT = { value: 0 }; // set by the room from the lamp level
export function patchFoliage(shader, sun = null, translucency = 0.5) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
#ifdef DOUBLE_SIDED
  normal *= faceDirection;
#endif`);
  if (!sun) {
    // indoor plants: a soft lift so they stay green and alive under the evening lamps (not dark shapes)
    shader.uniforms.uPlantLift = INDOOR_PLANT_LIFT;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPlantLift;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.9, 1.0, 0.75) * uPlantLift;\n#include <opaque_fragment>');
    return;
  }
  shader.uniforms.uSunDir = sun.uSunDir;
  shader.uniforms.uSunColor = sun.uSunColor;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir, uSunColor;')
    .replace('#include <opaque_fragment>', `{
  vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  vec3 toFrag = normalize(vViewPosition) * -1.0;
  float back = max(dot(-toFrag, sunV), 0.0);
  float trans = pow(back, 3.0) * 0.8 + 0.12;
  outgoingLight += diffuseColor.rgb * vec3(1.05, 1.0, 0.6) * uSunColor * trans * ${translucency.toFixed(3)} * 0.12 * step(0.0, uSunDir.y);
}
#include <opaque_fragment>`);
}
