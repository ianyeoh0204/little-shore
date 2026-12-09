// WebGL renderer setup: soft shadows. The scene renders into an HDR target (post.js), which applies
// exposure, tone mapping, grading and sRGB; `toneMappingExposure` is kept as the exposure value it reads.
import * as THREE from 'three';
import { QUALITY } from './quality.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false; // several passes per frame: world.render() resets once
  renderer.toneMappingExposure = 0.6;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

// dprCap comes from the Test panel's Resolution select; QUALITY caps it too.
export function resizeRenderer(renderer, camera, dprCap = 2) {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap, QUALITY.pixelRatioCap));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
