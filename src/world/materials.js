// Shared materials. Interior surfaces get a low environment intensity because walls don't
// occlude image-based light; the room's own bounce/lamp lights carry the interior.
import * as THREE from 'three';
import { woodTexture, thatchTexture, shutterTexture, fabricTexture } from './textures.js';

export const INTERIOR_ENV = 0.32;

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
    siding: wood('siding', { boards: 6, tone: [146, 116, 86], weather: 0.5, seed: 2 }),
    panel: wood('panel', { boards: 7, tone: [206, 148, 88], weather: 0.0, seed: 3 }, { envMapIntensity: INTERIOR_ENV, roughness: 0.7 }),
    trim: wood('trim', { boards: 4, tone: [128, 96, 66], weather: 0.35, seed: 4 }, { envMapIntensity: 0.7 }),
    floor: wood('floor', { boards: 6, tone: [176, 120, 72], weather: 0.02, seed: 5 }, { envMapIntensity: INTERIOR_ENV, roughness: 0.6 }),
    deck: wood('deck', { boards: 6, tone: [152, 124, 96], weather: 0.55, seed: 6, gap: 0.02 }),
    post: wood('post', { boards: 2, tone: [112, 88, 64], weather: 0.45, seed: 7 }),
    ceiling: wood('ceiling', { boards: 8, tone: [214, 166, 110], weather: 0.0, seed: 8 }, { envMapIntensity: INTERIOR_ENV }),
    rafter: wood('rafter', { boards: 5, tone: [150, 118, 80], weather: 0.25, seed: 9 }),
    furniture: wood('furniture', { boards: 3, tone: [150, 96, 58], weather: 0.0, seed: 10, gap: 0.004 }, { envMapIntensity: INTERIOR_ENV, roughness: 0.55 }),
    furnitureLight: wood('furnitureLight', { boards: 3, tone: [205, 160, 110], weather: 0.0, seed: 11, gap: 0.004 }, { envMapIntensity: INTERIOR_ENV, roughness: 0.6 }),
    door: wood('door', { boards: 5, tone: [132, 100, 70], weather: 0.3, seed: 12 }),
    thatch: new THREE.MeshStandardMaterial({ name: 'thatch', map: thatchTexture(), bumpMap: thatchTexture(), bumpScale: 3, roughness: 0.95 }),
    shutter: new THREE.MeshStandardMaterial({ name: 'shutter', map: shutterTexture(), roughness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ name: 'white', color: 0xf2ede2, roughness: 0.8, envMapIntensity: INTERIOR_ENV }),
    linen: new THREE.MeshStandardMaterial({ name: 'linen', map: fabricTexture('linen', [238, 232, 218]), roughness: 0.95, envMapIntensity: INTERIOR_ENV }),
    metal: new THREE.MeshStandardMaterial({ name: 'metal', color: 0x3a3632, roughness: 0.45, metalness: 0.8, envMapIntensity: INTERIOR_ENV }),
    rope: new THREE.MeshStandardMaterial({ name: 'rope', color: 0xa48b62, roughness: 1 }),
  };
  // Siding etc. repeat in metres via Kit uvScale; make sure the textures repeat.
  return M;
}
