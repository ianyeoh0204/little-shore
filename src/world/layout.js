// One source of truth for where things are. Units are metres.
// Compass: +X = east, -Z = north, +Z = south, +Y = up. Island centre at the origin. Sea level y = 0.
// The hut faces south (+Z), toward the lagoon and the low winter sun (which pours in through the big window).
// A small island (~35 × 31 m above the waterline): the hut, a beach in front and to the east, the pier, a few palms,
// greenery behind. The lagoon, the reef drop-off and the karst islands are the backdrop.

export const SEA_LEVEL = 0;

export const HUT = {
  x: 0, z: -1,           // centre of the interior
  w: 6.0, d: 5.0,        // interior size (x, z)
  wall: 0.14,            // wall thickness
  height: 2.8,           // floor to the wall top / tie beams (the ceiling above is vaulted to the ridge)
  ground: 1.35,          // flattened sand pad under the hut
  floorY: 1.95,          // top of the floor boards (0.6 m above the pad)
  porchDepth: 1.9,
  pitch: (30 * Math.PI) / 180,
  // Openings, in hut-local coordinates (origin = interior centre; heights above the floor).
  // Front (south) wall, local x (west -, east +):
  door: { x0: 0.95, x1: 1.85, top: 2.08 },
  window: { x0: -2.45, x1: -0.25, sill: 0.62, top: 2.22 },      // the big sea window over the window seat
  // East wall, local z (north -, south +): beside the desk.
  sideWindow: { z0: 0.6, z1: 1.45, sill: 0.95, top: 1.95 },
  // West wall, local z: between the bed and the window seat; the low golden sun pours in here.
  westWindow: { z0: 0.1, z1: 1.2, sill: 0.85, top: 2.0 },
  // North (back) wall, local x: over the kitchen counter.
  backWindow: { x0: 1.45, x1: 2.3, sill: 1.2, top: 1.86 },
};

// Interior zones (hut-local). Stage 3 fills these in; positions live here so the room, the lights and
// the colliders agree.
export const ZONES = {
  bed: { x0: -2.92, x1: -1.5, z0: -2.44, z1: -0.34 },          // head against the north wall
  bedside: { x0: -1.42, x1: -0.98, z0: -2.44, z1: -2.02 },
  shelf: { x0: -0.7, x1: 0.42, z0: -2.44, z1: -2.12, top: 1.86 }, // bookshelf, north wall
  kitchen: { x0: 0.78, x1: 2.92, z0: -2.44, z1: -1.84, top: 0.9 },// counter along the north wall
  desk: { x0: 2.3, x1: 2.92, z0: -0.95, z1: 0.42, top: 0.76 },  // against the east wall
  photoWall: { z0: -1.2, z1: 0.68, y0: 1.0, y1: 2.14 },          // on the east wall, above the desk
  seat: { x0: -2.92, x1: -0.08, z0: 1.92, z1: 2.5, top: 0.46 },  // window seat under the big window
  rug: { x: -0.35, z: 0.1, r: 1.15 },
  beams: [-1.6, 0, 1.6],                                          // tie beams (local z) at the wall top
};

// Pier: runs south from the beach in front of the hut into the shallows.
// z0/z1 are adjusted at load (props.js) so the pier starts where the sand drops below the deck; BOAT.z follows.
export const PIER = { x: 5.4, z0: 9, z1: 23, width: 1.5, deckY: 0.88 };

// Rowboat moored on the east side of the pier end.
export const BOAT = { x: 7.1, z: 19, yaw: 0.12 };

// Start: inside, near the middle of the room on the rug, facing the big sea window.
// (x, z) world; (lookX, lookZ) the point the view faces.
export const START = { x: HUT.x - 0.35, z: HUT.z - 0.3, lookX: HUT.x - 1.35, lookZ: HUT.z + 2.5, pitch: -0.03 };

// Distant limestone karst islands (x, z, height, radius). Mostly south, in the window's view and the sunset.
export const KARSTS = [
  { x: 330, z: 760, h: 175, r: 70, seed: 3 },
  { x: 820, z: 560, h: 220, r: 95, seed: 5 },
  { x: -470, z: 900, h: 140, r: 70, seed: 9 },
  { x: -1150, z: 640, h: 190, r: 105, seed: 13 },
  { x: 1500, z: 1250, h: 260, r: 150, seed: 11 },
  // a far, pale row behind (layered silhouettes in the haze)
  { x: -200, z: 1900, h: 230, r: 120, seed: 17, far: true },
  { x: 650, z: 2300, h: 300, r: 160, seed: 19, far: true },
  { x: -1500, z: 1700, h: 210, r: 130, seed: 23, far: true },
  { x: 2300, z: 1900, h: 240, r: 150, seed: 29, far: true },
];

// Outdoor decorations (decorations.js); vegetation and the meadow keep these spots clear.
export const DECOR = {
  hammockPalm: { x: -10.6, z: 4.0, h: 7.2 },      // a second palm for the hammock (with the palm at -8.4, 6.2)
  chairs: { x: -4.6, z: 9.9 },                     // two beach chairs and an umbrella
  sandcastle: { x: -1.3, z: 14.1 },
  tidePool: { x: 9.7, z: 10.3 },
  garden: { x: 8.4, z: 4.2, w: 2.6, d: 1.7, yaw: 0.12 }, // a little flower garden with a picket fence
  mailbox: { x: 2.75, z: 4.75 },
  sign: { x: 6.75, z: 10.4 },
};
// circles (x, z, r) kept free of bushes and grass
export const DECOR_CLEAR = [
  [-9.5, 5.1, 1.7], [-4.6, 9.9, 1.8], [-1.3, 14.1, 1.0], [9.7, 10.3, 1.6], [8.4, 4.2, 2.0], [2.75, 4.75, 0.5], [6.75, 10.4, 0.6],
];

export const PLAYER = { eye: 1.6, radius: 0.26, walk: 1.6, jog: 3.2, stepUp: 0.36, maxWade: 0.5 };

// Hut helpers in world coordinates.
export function hutToWorld(lx, lz) { return [HUT.x + lx, HUT.z + lz]; }
export const HUT_INTERIOR = {
  minX: HUT.x - HUT.w / 2, maxX: HUT.x + HUT.w / 2,
  minZ: HUT.z - HUT.d / 2, maxZ: HUT.z + HUT.d / 2,
};
