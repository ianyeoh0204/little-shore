// Central quality settings. Later stages read from QUALITY instead of hard-coding costs.
// High is the default (quality first); Low is the start of the phone preset (Stage 8).

const PRESETS = {
  high: {
    shadowMapSize: 4096,
    shadowExtent: 26,      // half-size of the sun shadow box around the player (m)
    pixelRatioCap: 2,
    waterRings: 260,
    waterSegments: 320,
    waterDetail: 1,        // normal-map octaves / sparkle detail (0..1)
    lampShadow: true,
    terrainSegments: 400,
    envSize: 256,
  },
  low: {
    shadowMapSize: 1024,
    shadowExtent: 20,
    pixelRatioCap: 1,
    waterRings: 140,
    waterSegments: 160,
    waterDetail: 0.5,
    lampShadow: false,
    terrainSegments: 240,
    envSize: 128,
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
