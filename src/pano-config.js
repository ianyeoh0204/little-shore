// Regions of the 360° room painting, in image UV: u = 0..1 left→right (u = 0.5 is straight ahead),
// v = 0..1 top→bottom. Rects are [u0, v0, u1, v1]; a rect with u0 > u1 wraps across the left/right seam.
//
// Measured on the Gemini panorama v1 (concepts/gemini-room-day-v1.webp, 1408×704).
// Re-measure if the painting changes.
export const PANO_CONFIG = {
  // Vertical coverage of the image in degrees above/below the horizon. null = derive from the aspect ratio
  // (2:1 → ±90°; wider images cover less; narrower ones are capped at ±90°).
  vMax: null,
  seamBlend: 0.006, // width (in u) of the cross-fade across the left/right seam

  window: [0.415, 0.31, 0.615, 0.61], // tap → go outside; rain/snow and night sky only show here
  door: [0.916, 0.263, 0.082, 0.81], // tap → go outside (the door is behind you, across the seam)
  sea: [0.426, 0.483, 0.593, 0.597], // shimmer + blinking glints
  sky: [0.426, 0.33, 0.593, 0.483], // slow cloud drift; stars at night (no night image)
  curtain: [0.355, 0.284, 0.451, 0.639], // breeze, more at the hem
  plants: [[0.341, 0.249, 0.394, 0.49], [0.611, 0.263, 0.668, 0.511]], // hanging plants swing (max 2)
  lamp: { u: 0.695, v: 0.518, radius: 0.35 }, // warm glow at night; radius in radians
  board: [0.726, 0.372, 0.831, 0.551], // the empty cork board; photos go here
  boardGrid: { rows: 3, cols: 4 },
};
