// One source of truth for where things are. Units are metres.
// Compass: +X = east, -Z = north, +Z = south, +Y = up. Island centre at the origin. Sea level y = 0.
// The hut faces south (+Z), toward the lagoon and the low winter sun.

export const SEA_LEVEL = 0;

export const HUT = {
  x: 0, z: 20,           // centre of the interior
  w: 4.0, d: 3.5,        // interior size (x, z)
  wall: 0.12,            // wall thickness
  height: 2.6,           // floor to ceiling
  ground: 1.55,          // flattened sand pad under the hut
  floorY: 2.15,          // top of the floor boards (0.6 m above the pad)
  porchDepth: 1.7,
  pitch: (34 * Math.PI) / 180,
  // Openings on the front (south) wall, in hut-local x (west -, east +), heights above the floor.
  door: { x0: 0.62, x1: 1.52, top: 2.04 },
  window: { x0: -1.4, x1: -0.3, sill: 0.88, top: 1.98 },
  // A small window on the east wall (hut-local z, north -, south +).
  sideWindow: { z0: -1.15, z1: -0.45, sill: 1.15, top: 1.8 },
};

// Pier: runs south from the rocks in front of the hut into the shallows.
// z0/z1 are adjusted at load (props.js) so the pier starts where the sand drops below the deck; BOAT.z follows.
export const PIER = { x: 5.2, z0: 30.5, z1: 43.5, width: 1.5, deckY: 0.88 };

// Rowboat moored on the east side of the pier end.
export const BOAT = { x: 6.9, z: 41.6, yaw: 0.12 };

// Start: on the sandy point south-west of the hut; hut left of centre, pier and boat ahead, karsts to the right.
// (lookX, lookZ) is the point the view faces.
export const START = { x: -15.5, z: 38.5, lookX: 4.5, lookZ: 30.5, pitch: -0.03 };

// Distant limestone karst islands (x, z, height, radius). Mostly to the south-east.
export const KARSTS = [
  { x: 850, z: 260, h: 170, r: 120, seed: 3 },
  { x: 1250, z: 640, h: 230, r: 170, seed: 5 },
  { x: 680, z: 560, h: 105, r: 80, seed: 9 },
  { x: 1750, z: -120, h: 150, r: 150, seed: 13 },
  { x: -280, z: 1450, h: 180, r: 150, seed: 11 },
];

export const PLAYER = { eye: 1.6, radius: 0.28, walk: 2.2, jog: 4.2, stepUp: 0.36, maxWade: 0.5 };

// Hut helpers in world coordinates.
export function hutToWorld(lx, lz) { return [HUT.x + lx, HUT.z + lz]; }
export const HUT_INTERIOR = {
  minX: HUT.x - HUT.w / 2, maxX: HUT.x + HUT.w / 2,
  minZ: HUT.z - HUT.d / 2, maxZ: HUT.z + HUT.d / 2,
};
