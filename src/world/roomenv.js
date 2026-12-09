// A warm "room" environment for interior materials: soft, shadowless bounce light from cream walls,
// a honey floor and ceiling, the bright sea window (south) and a sun patch on the floor — or, at night,
// lamp-lit amber walls and a dark blue window. Rendered once into PMREM maps; world.js picks day/night
// and scales envMapIntensity with the daylight coming in (or the lamps).
import * as THREE from 'three';
import { HUT } from './layout.js';

function buildScene(night) {
  const scene = new THREE.Scene();
  const W = HUT.w / 2, D = HUT.d / 2;
  const eye = 1.5;
  const c = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide });
  const plane = (w, h, m, pos, rotY = 0, rotX = 0) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(...pos);
    p.rotation.set(rotX, rotY, 0, 'YXZ');
    scene.add(p);
    return p;
  };
  const wall = night ? c(0.42, 0.26, 0.14) : c(0.9, 0.78, 0.6);
  const floor = night ? c(0.3, 0.17, 0.08) : c(0.74, 0.5, 0.28);
  const ceil = night ? c(0.32, 0.19, 0.1) : c(0.8, 0.6, 0.38);
  const H = 3.6;
  plane(2 * W, H, wall, [0, H / 2 - eye, -D]);
  plane(2 * W, H, wall, [0, H / 2 - eye, D], Math.PI);
  plane(2 * D, H, wall, [-W, H / 2 - eye, 0], Math.PI / 2);
  plane(2 * D, H, wall, [W, H / 2 - eye, 0], -Math.PI / 2);
  plane(2 * W, 2 * D, floor, [0, -eye, 0], 0, -Math.PI / 2);
  plane(2 * W, 2 * D, ceil, [0, H - eye, 0], 0, Math.PI / 2);
  const wo = HUT.window;
  const winM = night ? c(0.03, 0.05, 0.12) : c(1.7, 1.9, 2.1);
  plane(wo.x1 - wo.x0, wo.top - wo.sill, winM, [(wo.x0 + wo.x1) / 2, (wo.sill + wo.top) / 2 - eye, D - 0.02], Math.PI);
  const sw = HUT.sideWindow;
  plane(sw.z1 - sw.z0, sw.top - sw.sill, winM, [W - 0.02, (sw.sill + sw.top) / 2 - eye, (sw.z0 + sw.z1) / 2], -Math.PI / 2);
  const ww = HUT.westWindow;
  plane(ww.z1 - ww.z0, ww.top - ww.sill, winM, [-W + 0.02, (ww.sill + ww.top) / 2 - eye, (ww.z0 + ww.z1) / 2], Math.PI / 2);
  if (!night) {
    // the sunlit patch on the floor and its glow on the opposite wall
    plane(2.2, 1.6, c(2.6, 1.9, 1.1), [-0.8, -eye + 0.01, 0.4], 0, -Math.PI / 2);
    plane(2.5, 1.2, c(1.25, 1.0, 0.7), [0.3, 0.6 - eye, -D + 0.02]);
  } else {
    // lamp glows: bedside (north-west), desk (east), string lights (near the window beam)
    plane(1.4, 1.0, c(2.6, 1.5, 0.6), [-1.2, 0.8 - eye, -D + 0.02]);
    plane(1.2, 1.0, c(2.2, 1.3, 0.55), [W - 0.02, 1.2 - eye, -0.6], -Math.PI / 2);
    plane(4.5, 0.5, c(1.8, 1.0, 0.45), [0, 2.5 - eye, 1.5], 0, Math.PI / 2);
  }
  return scene;
}

export function createRoomEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const day = pmrem.fromScene(buildScene(false), 0.04, 0.05, 20).texture;
  const night = pmrem.fromScene(buildScene(true), 0.04, 0.05, 20).texture;
  pmrem.dispose();
  return { day, night };
}
