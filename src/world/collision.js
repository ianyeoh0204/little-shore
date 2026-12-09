// Simple walking physics: the player is a vertical capsule (circle in xz + height).
// Shapes:
//  - boxes:     axis-aligned solids (walls, furniture). {minX,maxX,minZ,maxZ,bottom,top, active?()}
//  - circles:   round solids (trunks, rocks). {x,z,r,bottom,top}
//  - platforms: walkable tops that are solid below (floors, porch, steps, pier). {minX,maxX,minZ,maxZ,top,bottom}
// Anything whose top is within stepUp of your feet is stepped onto; anything higher blocks you.
import { PLAYER } from './layout.js';

export function createCollision(terrainHeight) {
  const boxes = [], circles = [], platforms = [];
  const BODY = 1.75;

  const inBox = (b, x, z, pad = 0) => x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad;

  // Highest walkable surface at (x, z) reachable from feetY.
  function supportAt(x, z, feetY = Infinity) {
    let h = terrainHeight(x, z);
    for (const p of platforms) {
      if (p.top > h && p.top <= feetY + PLAYER.stepUp && inBox(p, x, z)) h = p.top;
    }
    return h;
  }

  // Surface ignoring step limits (for props, tap targets, camera).
  function groundHeight(x, z) {
    let h = terrainHeight(x, z);
    for (const p of platforms) if (p.top > h && inBox(p, x, z)) h = p.top;
    return h;
  }

  const blocks = (s, feetY) => s.top > feetY + PLAYER.stepUp && s.bottom < feetY + BODY && (!s.active || s.active());

  // Push a circle (x,z,r) out of every blocking shape. Returns adjusted {x,z}.
  function pushOut(x, z, feetY, r = PLAYER.radius) {
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const b of boxes.concat(platforms)) {
        if (!blocks(b, feetY) || !inBox(b, x, z, r)) continue;
        const cx = Math.min(Math.max(x, b.minX), b.maxX), cz = Math.min(Math.max(z, b.minZ), b.maxZ);
        let dx = x - cx, dz = z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-5) {
          // centre inside the box: leave by the nearest side
          const opts = [[b.minX - r - x, 0], [b.maxX + r - x, 0], [0, b.minZ - r - z], [0, b.maxZ + r - z]];
          opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]));
          x += opts[0][0]; z += opts[0][1];
        } else {
          dx /= d; dz /= d;
          x = cx + dx * r; z = cz + dz * r;
        }
        moved = true;
      }
      for (const c of circles) {
        if (!blocks(c, feetY)) continue;
        const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
        if (d >= m) continue;
        if (d < 1e-5) { x += m; continue; }
        x = c.x + (dx / d) * m; z = c.z + (dz / d) * m;
        moved = true;
      }
      if (!moved) break;
    }
    return { x, z };
  }

  // Try to move from (x,z) by (dx,dz). Respects solids and wading depth.
  function move(x, z, dx, dz, feetY, waterHeight) {
    const ok = (px, pz) => {
      const s = supportAt(px, pz, feetY);
      return s >= waterHeight(px, pz) - PLAYER.maxWade;
    };
    let p = pushOut(x + dx, z + dz, feetY);
    if (ok(p.x, p.z)) return p;
    p = pushOut(x + dx, z, feetY);
    if (ok(p.x, p.z)) return p;
    p = pushOut(x, z + dz, feetY);
    if (ok(p.x, p.z)) return p;
    return { x, z };
  }

  return {
    boxes, circles, platforms,
    addBox(b) { boxes.push(b); return b; },
    addCircle(c) { circles.push(c); return c; },
    addPlatform(p) { platforms.push({ bottom: -100, ...p }); return p; },
    supportAt, groundHeight, pushOut, move,
  };
}
