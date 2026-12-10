// Central quality settings. Later stages read from QUALITY instead of hard-coding costs.
// High is the default (quality first); Low is the start of the phone preset (Stage 8).

const PRESETS = {
  high: {
    shadowMapSize: 4096,
    shadowExtent: 17,      // half-size of the sun shadow box around the player (m)
    pixelRatioCap: 2,
    waterRings: 260,
    waterSegments: 320,
    waterDetail: 1,        // normal-map octaves / sparkle detail (0..1)
    lampShadow: false,     // point-light shadows are sampled by every lit pixel (~7 ms at 2560×1600); GTAO grounds things instead
    areaLight: true,       // one area light at the big window
    terrainSegments: 400,
    envSize: 256,
    msaa: 2,               // samples on the HDR scene target (4× at 2× DPR hits a memory-bandwidth cliff on M1)
    ao: true,              // ground-truth ambient occlusion from the scene depth
    aoScale: 0.5,          // AO resolution relative to the drawing buffer
    bloom: true,           // soft bloom on the brightest highlights only
    fxaa: false,           // MSAA covers edges on High
    grassDensity: 1,       // share of the instanced grass blades drawn
    grassFar: 46,          // grass fades out by this distance (m)
    fireflies: 260,
    mist: true,            // layered sea mist toward the karsts
  },
  low: {
    shadowMapSize: 1024,
    shadowExtent: 15,
    pixelRatioCap: 1,
    waterRings: 140,
    waterSegments: 160,
    waterDetail: 0.5,
    lampShadow: false,
    areaLight: false,
    terrainSegments: 240,
    envSize: 128,
    msaa: 0,
    ao: false,
    aoScale: 0.5,
    bloom: false,
    fxaa: true,
    grassDensity: 0.35,
    grassFar: 30,
    fireflies: 90,
    mist: false,
  },
};

export const QUALITY = { level: 'high', ...PRESETS.high };

const listeners = new Set();
export function onQualityChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setQualityLevel(level) {
  if (!PRESETS[level]) return;
  Object.assign(QUALITY, PRESETS[level], { level });
  for (const fn of listeners) fn(QUALITY);
}
