// "Stroll": a calm auto-walk around the island — out the door, down the steps, along the beach, out to
// the end of the pier (a pause to look at the sea and the karsts), and back home to the window seat.
// It steers the normal walking controls (same speed, easing and collisions) by keeping a "carrot" a little
// ahead along a smooth path; the view turns slowly toward where you're going. Any key, drag or tap cancels.
import * as THREE from 'three';
import { HUT, PIER, START } from './layout.js';

const LEAD = 1.1;        // carrot distance ahead of you along the path (m)
const LOOK_AHEAD = 2.6;  // the view aims this far ahead (m)

export function createStroll(controls, canvas) {
  const st = controls.state;
  let path = null, len = 0, s = 0, pauseT = 0, pauses = [], endLook = null, finishing = 0, stallT = 0, lastS = 0;
  const listeners = new Set();
  const v = new THREE.Vector3(), w = new THREE.Vector3();

  // Waypoints are read from layout.js at call time (props.js moves the pier ends at load).
  function loop() {
    const D = HUT.d / 2, T = HUT.wall;
    const doorX = HUT.x + (HUT.door.x0 + HUT.door.x1) / 2;
    const front = HUT.z + D + T;                 // outer face of the front wall
    const porchEdge = front + HUT.porchDepth;
    const px = PIER.x, z0 = PIER.z0, z1 = PIER.z1;
    return {
      pts: [
        [doorX - 0.25, HUT.z + 0.4],              // inside, by the door
        [doorX, HUT.z + D - 0.35],
        [doorX, front + 0.5],                     // porch
        [doorX, porchEdge + 0.75],                // down the steps
        [doorX - 0.6, porchEdge + 2.6],           // onto the sand
        [-2.6, porchEdge + 4.6],                  // a little way west along the beach
        [-1.2, porchEdge + 6.6],
        [1.8, porchEdge + 6.2],
        [px - 0.35, z0 - 1.3],                    // to the pier
        [px, z0 + 0.6],
        [px, z1 - 0.9],                           // the end of the pier (pause)
        [px - 0.1, z0 + 0.4],                     // back
        [px - 1.2, z0 - 1.6],
        [doorX + 0.5, porchEdge + 2.4],
        [doorX, porchEdge + 0.7],
        [doorX, front + 0.45],
        [doorX, HUT.z + D - 0.4],
        [doorX - 0.4, HUT.z + 0.6],
        [START.x, START.z],                       // home, facing the big window
      ],
      pauseAt: [[10, 4.5, [px - 0.4, z1 + 30]]], // [waypoint index, seconds, look-at point]
      outdoor: [4, 10],                           // joining from outside: the outbound beach waypoints and the pier
    };
  }

  function start() {
    const L = loop();
    // begin at the waypoint nearest to where you are (so it works from anywhere), walk the rest of the loop
    const inHut = Math.abs(st.x - HUT.x) < HUT.w / 2 + HUT.wall && st.z > HUT.z - HUT.d / 2 - HUT.wall && st.z < HUT.z + HUT.d / 2 + HUT.wall + HUT.porchDepth;
    let best = 0, bd = Infinity;
    L.pts.forEach(([x, z], i) => {
      if (!inHut && (i < L.outdoor[0] || i > L.outdoor[1])) return; // outside: join the loop on the sand
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < bd) { bd = d; best = i; }
    });
    if (best === L.pts.length - 1) best = 0; // already home: do the whole loop
    const lead = [new THREE.Vector3(st.x, 0, st.z)];
    // behind or beside the hut: walk around its side first rather than into its walls
    const front = HUT.z + HUT.d / 2 + HUT.wall + HUT.porchDepth;
    if (!inHut && st.z < front + 0.5 && Math.abs(st.x - HUT.x) < 9) {
      // a corridor just outside the walls: along the back, down one side, out onto the beach
      const side = st.x >= HUT.x ? 1 : -1;
      const sx = HUT.x + side * (HUT.w / 2 + HUT.wall + 0.48), backZ = HUT.z - HUT.d / 2 - HUT.wall - 0.45;
      if (st.z < backZ + 0.3) lead.push(new THREE.Vector3(THREE.MathUtils.clamp(st.x, HUT.x - 3, HUT.x + 3), 0, backZ));
      lead.push(new THREE.Vector3(sx, 0, Math.max(Math.min(st.z, front), backZ)), new THREE.Vector3(sx, 0, front + 0.9));
    }
    const pts = [...lead, ...L.pts.slice(best + (bd < 0.6 ? 1 : 0)).map(([x, z]) => new THREE.Vector3(x, 0, z))];
    path = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    len = path.getLength();
    // pause positions as arc lengths
    pauses = [];
    const lens = path.getLengths(pts.length * 40);
    for (const [idx, secs, look] of L.pauseAt) {
      const k = idx - best + 1 - (bd < 0.6 ? 1 : 0);
      if (k < 1 || k >= pts.length) continue;
      // arc length of the path sample closest to that waypoint
      let bs = 0, bdd = Infinity;
      for (let i = 0; i < lens.length; i++) {
        path.getPoint(i / (lens.length - 1), v);
        const d = v.distanceTo(pts[k]);
        if (d < bdd) { bdd = d; bs = lens[i]; }
      }
      pauses.push({ s: bs, secs, look, used: false });
    }
    endLook = [START.lookX, START.lookZ];
    s = 0; pauseT = 0; finishing = 0; stallT = 0; lastS = 0;
    st.fly = false;
    st.pace = 0.8;
    for (const fn of listeners) fn(true);
  }

  function stop() {
    if (!path) return;
    path = null;
    st.target = null;
    st.pace = 1;
    for (const fn of listeners) fn(false);
  }

  // shortest-angle easing (the view yaw never wraps)
  function easeYaw(target, k) {
    let d = target - st.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    st.yaw += d * k;
  }
  const yawTo = (x, z) => Math.atan2(-(x - st.x), -(z - st.z));

  function update(dt) {
    if (!path) return;
    // progress: the closest path point to you, searched just ahead of the last one (monotonic)
    let bestS = s, bd = Infinity;
    for (let ds = 0; ds <= 1.5; ds += 0.05) {
      const ss = Math.min(len, s + ds);
      path.getPointAt(ss / len, v);
      const d = Math.hypot(v.x - st.x, v.z - st.z);
      if (d < bd) { bd = d; bestS = ss; }
    }
    s = bestS;

    // pauses: stand still and look out
    const p = pauses.find((q) => !q.used && s >= q.s - 0.35);
    if (p) {
      st.target = null;
      pauseT += dt;
      easeYaw(yawTo(p.look[0], p.look[1]), 1 - Math.exp(-dt * 1.2));
      st.pitch += (0.02 - st.pitch) * (1 - Math.exp(-dt * 1.0));
      if (pauseT > p.secs) { p.used = true; pauseT = 0; }
      return;
    }

    const k = 1 - Math.exp(-dt * 1.6);
    if (s >= len - 0.35) {
      // arrived: settle, turn to the window, then hand control back
      st.target = null;
      finishing += dt;
      easeYaw(yawTo(endLook[0], endLook[1]), 1 - Math.exp(-dt * 1.4));
      st.pitch += (START.pitch - st.pitch) * k;
      if (finishing > 2.2) stop();
      return;
    }
    // never push against something forever: if no progress for a few seconds, end the stroll quietly
    if (s > lastS + 0.05) { lastS = s; stallT = 0; } else if ((stallT += dt) > 3) { stop(); return; }
    path.getPointAt(Math.min(len, s + LEAD) / len, v);
    // re-issued every frame, so the walking controls' "stuck" timeout (door still opening) can't end the stroll
    st.target = { x: v.x, z: v.z };
    st.stuck = 0;
    path.getPointAt(Math.min(len, s + LOOK_AHEAD) / len, w);
    if (Math.hypot(w.x - st.x, w.z - st.z) > 0.3) easeYaw(yawTo(w.x, w.z), k);
    const inside = st.feet > HUT.floorY - 0.3 && Math.abs(st.x - HUT.x) < HUT.w / 2 && Math.abs(st.z - HUT.z) < HUT.d / 2;
    st.pitch += ((inside ? -0.04 : -0.08) - st.pitch) * (1 - Math.exp(-dt * 1.0));
  }

  // Any input of your own takes over.
  const cancel = () => stop();
  window.addEventListener('keydown', (e) => { if (!/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target?.tagName || '')) cancel(); });
  canvas.addEventListener('pointerdown', cancel);
  window.addEventListener('wheel', cancel, { passive: true });

  return {
    start, stop, update,
    toggle() { if (path) stop(); else start(); },
    get active() { return !!path; },
    onChange(fn) { listeners.add(fn); },
  };
}
