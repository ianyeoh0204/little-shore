// First-person walking, calm: an unhurried walk (~1.6 m/s), eased acceleration and an eased, damped look
// (input sets a target view; the camera glides to it). No head bob.
// Desktop: drag to look, WASD/arrows to move (Q/E turn), Shift to jog, click the ground to walk there.
// Touch: left-side virtual joystick to move, right-side drag to look, tap the ground to walk there (no jog).
import * as THREE from 'three';
import { PLAYER } from './layout.js';

export function createControls({ camera, canvas, collision, getWaterHeight, raycastTargets = () => [], onTap = null }) {
  const state = {
    x: 0, z: 0, feet: 0, yaw: 0, pitch: 0,   // yaw/pitch: where you want to look (input)
    viewYaw: 0, viewPitch: 0,                 // where the camera looks (eased toward yaw/pitch)
    vx: 0, vz: 0,
    target: null, stuck: 0, fly: false,
    wading: 0,
    enabled: true,
    pace: 1,                                  // walking-speed multiplier (the Stroll walks a little slower)
  };
  const keys = new Set();
  const isTyping = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target?.tagName || '');
  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || !state.enabled) return;
    keys.add(e.code);
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (/^(Key[WASDQE]|Arrow)/.test(e.code)) state.target = null;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // --- Joystick UI (touch only) ---
  const joy = document.createElement('div');
  joy.id = 'joy';
  joy.innerHTML = '<div class="knob"></div>';
  joy.hidden = true;
  document.body.appendChild(joy);
  const knob = joy.firstChild;
  const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
  const look = { id: null, lx: 0, ly: 0, sx: 0, sy: 0, t0: 0, moved: 0 };

  canvas.addEventListener('pointerdown', (e) => {
    if (!state.enabled) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.4 && stick.id === null) {
      Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
      joy.hidden = false;
      joy.style.left = `${e.clientX}px`;
      joy.style.top = `${e.clientY}px`;
      knob.style.transform = 'translate(-50%, -50%)';
      state.target = null;
      return;
    }
    if (look.id !== null) return;
    Object.assign(look, { id: e.pointerId, lx: e.clientX, ly: e.clientY, sx: e.clientX, sy: e.clientY, t0: performance.now(), moved: 0 });
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
      const len = Math.hypot(dx, dy), max = 55;
      const k = len > max ? max / len : 1;
      stick.x = (dx * k) / max; stick.y = (dy * k) / max;
      knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
      return;
    }
    if (e.pointerId !== look.id) return;
    const dx = e.clientX - look.lx, dy = e.clientY - look.ly;
    look.lx = e.clientX; look.ly = e.clientY;
    look.moved = Math.max(look.moved, Math.hypot(e.clientX - look.sx, e.clientY - look.sy));
    const sens = e.pointerType === 'touch' ? 0.005 : 0.0036;
    state.yaw -= dx * sens;
    state.pitch = Math.max(-1.35, Math.min(1.35, state.pitch - dy * sens));
  });
  const end = (e) => {
    if (e.pointerId === stick.id) {
      stick.id = null; stick.x = stick.y = 0;
      joy.hidden = true;
      return;
    }
    if (e.pointerId !== look.id) return;
    const tap = look.moved < 7 && performance.now() - look.t0 < 400;
    look.id = null;
    if (tap && e.type === 'pointerup' && !(api.onTap && api.onTap(e.clientX, e.clientY))) walkToScreen(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // --- Tap/click to walk ---
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function walkToScreen(cx, cy) {
    ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    // ray-march the walkable surface
    let hitT = null, prev = 0;
    for (let t = 0.3; t < 70; t += t < 10 ? 0.15 : 0.4) {
      const px = o.x + d.x * t, pz = o.z + d.z * t, py = o.y + d.y * t;
      if (py <= collision.groundHeight(px, pz)) {
        let a = prev, b = t;
        for (let i = 0; i < 12; i++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m <= collision.groundHeight(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m;
        }
        hitT = b;
        break;
      }
      prev = t;
    }
    // walls / furniture in between?
    ray.far = hitT ?? 70;
    const hits = ray.intersectObjects(raycastTargets(), true);
    let tx, tz;
    if (hits.length && (hitT === null || hits[0].distance < hitT)) {
      const h = hits[0];
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      if (n.y > 0.6) { tx = h.point.x; tz = h.point.z; }
      else { tx = h.point.x - d.x * 0.4; tz = h.point.z - d.z * 0.4; }
    } else if (hitT !== null) {
      tx = o.x + d.x * hitT; tz = o.z + d.z * hitT;
    } else return;
    state.target = { x: tx, z: tz };
    state.stuck = 0;
  }

  function teleport(x, y, z, yaw = state.yaw, pitch = state.pitch) {
    state.x = x; state.z = z;
    state.feet = y ?? collision.groundHeight(x, z);
    // an explicit height above the ground = free "fly" camera for screenshots, until you move
    state.fly = y !== undefined && y !== null && y > collision.groundHeight(x, z) + 0.5;
    state.yaw = yaw; state.pitch = pitch;
    state.viewYaw = yaw; state.viewPitch = pitch;
    state.vx = state.vz = 0;
    state.target = null;
    apply();
  }

  function apply(dt = 0) {
    // eased look: exponential damping toward the target view (frame-rate independent)
    const k = dt > 0 ? 1 - Math.exp(-dt * 9) : 1;
    state.viewYaw += (state.yaw - state.viewYaw) * k;
    state.viewPitch += (state.pitch - state.viewPitch) * k;
    camera.position.set(state.x, state.feet + PLAYER.eye, state.z);
    camera.rotation.set(state.viewPitch, state.viewYaw, 0, 'YXZ');
  }

  function update(dt) {
    let f = 0, r = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;
    if (keys.has('KeyQ')) state.yaw += dt * 1.3;
    if (keys.has('KeyE')) state.yaw -= dt * 1.3;
    if (stick.id !== null) { f -= stick.y; r += stick.x; }
    if (state.fly) {
      if (!f && !r && !state.target) { apply(dt); return; }
      state.fly = false;
    }
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    let wx = -sin * f + cos * r, wz = -cos * f - sin * r;
    if (state.target && !f && !r) {
      const dx = state.target.x - state.x, dz = state.target.z - state.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.15) state.target = null;
      else { wx = dx / d * Math.min(1, d / 0.6); wz = dz / d * Math.min(1, d / 0.6); }
    }
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }
    const jog = keys.has('ShiftLeft') || keys.has('ShiftRight');
    // wading slows you down
    const water = getWaterHeight(state.x, state.z);
    state.wading = Math.max(0, water - state.feet);
    const speed = (jog ? PLAYER.jog : PLAYER.walk * state.pace) * (1 - Math.min(0.55, state.wading * 1.1));
    // eased acceleration (gentle start and stop)
    const k = 1 - Math.exp(-dt * 5.5);
    state.vx += (wx * speed - state.vx) * k;
    state.vz += (wz * speed - state.vz) * k;
    if (Math.hypot(state.vx, state.vz) > 1e-3) {
      const px = state.x, pz = state.z;
      const p = collision.move(state.x, state.z, state.vx * dt, state.vz * dt, state.feet, getWaterHeight);
      state.x = p.x; state.z = p.z;
      if (state.target) {
        const progressed = Math.hypot(p.x - px, p.z - pz);
        state.stuck = progressed < speed * dt * 0.25 ? state.stuck + dt : 0;
        if (state.stuck > 0.5) state.target = null;
      }
    }
    // follow the ground (fast going up steps, a touch softer going down)
    const ground = collision.supportAt(state.x, state.z, state.feet);
    const dy = ground - state.feet;
    state.feet += dy * Math.min(1, dt * (dy > 0 ? 14 : 9));
    if (Math.abs(dy) < 0.002) state.feet = ground;
    apply(dt);
  }

  // Pause input (e.g. while the album viewer is open): held keys are released, the walk target dropped.
  function setEnabled(on) {
    state.enabled = on;
    if (!on) { keys.clear(); state.target = null; stick.id = null; stick.x = stick.y = 0; look.id = null; joy.hidden = true; }
  }
  const api = { state, update, teleport, walkToScreen, keys, setEnabled, onTap };
  return api;
}
