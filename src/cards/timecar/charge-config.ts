/** Local and device-pixel bounds for the car, trails and shader. */
export const MARGIN = 130;
export const ORB_Y = 0.52;
export const OFFSCREEN_PX = 40;
export const TRAIL_MARGIN = { above: 170, behind: 60, below: 40 } as const;
export const MAX_FIRE_PX = 4000;
export const MAX_SHADER_PX = 4096;
export const ARC_LIFE_MS = { max: 220, min: 90 } as const;
export const SLICE_BOLTS = [0.2, 0.5, 0.8] as const;
export const SLICE_JAG_MS = { max: 55, min: 26 } as const;
export const CUT_FEATHER_PX = { inside: 4, outside: 22 } as const;
export const SLICE_OPEN_MS = 220;
export const SNAP_FLASH_MS = 400;
export const FLASH_FORKS = [
  { count: 5, reach: 50 },
  { count: 7, reach: 95 },
  { count: 9, reach: 165 },
] as const;
export const LAMPS = {
  bloom: [
    { opacity: 0.22, radius: 34 },
    { opacity: 0.85, radius: 9 },
  ],
  heads: [
    { x: 0.025, y: 0.27 },
    { x: 0.025, y: 0.74 },
  ],
  spill: 26,
  tails: [
    { x: 0.955, y: 0.2 },
    { x: 0.955, y: 0.78 },
  ],
} as const;
export const ROOM_DIM = {
  carPool: 0.32,
  clearPx: 50,
  fullPx: 400,
  inSeconds: 0.22,
  liftSeconds: 0.3,
  outer: 0.9,
  outSeconds: 1.1,
  parked: 0.6,
  poolMax: 0.42,
  poolSeconds: 0.18,
  returnMs: 1000,
  rgb: [6, 8, 16],
} as const;
export const PLASMA_LIGHT = {
  gradient:
    "radial-gradient(closest-side, rgba(110, 185, 255, 0.34), rgba(70, 140, 255, 0.22) 26%, rgba(50, 110, 255, 0.1) 55%, rgba(50, 105, 255, 0.03) 80%, rgba(50, 105, 255, 0) 100%)",
  opacity: 1,
  radiusPx: 580,
} as const;
export const PLASMA_LAMP = { curve: 0.7, weight: 1 } as const;
export const PLASMA_FLICKER = {
  easeSeconds: 0.04,
  holdMs: { max: 100, min: 30 },
  max: 1.12,
  min: 0.88,
} as const;
export const DIM_STOPS = 14;
export const STEAM_UPLOAD_DELAY_MS = 1500;
export const COIL_GLOW = { bloom: 8.5, blur: 2.4, pulseGap: 42 } as const;
export const ROAD_SHAKE_PX = 0.35;
export const TWINKLE_LIFE_MS = 220;
export const SHAKE_PX = 0.7;
export const SHAKE_FROM = 0.6;
export const BUMPER = {
  hood: 34,
  layers: [
    { opacity: 0.05, rgb: "35, 130, 255", width: 12 },
    { opacity: 0.09, rgb: "45, 150, 255", width: 8.5 },
    { opacity: 0.16, rgb: "65, 180, 255", width: 6 },
    { opacity: 0.28, rgb: "115, 210, 255", width: 4 },
    { opacity: 0.52, rgb: "185, 238, 255", width: 2.5 },
    { opacity: 0.95, rgb: "255, 255, 255", width: 1.3 },
  ],
} as const;
export const MOTE_LOOK = {
  layers: [
    { core: false, opacity: 0.24, width: 7.8 },
    { core: false, opacity: 0.44, width: 4.8 },
    { core: true, opacity: 0.72, width: 2.8 },
    { core: true, opacity: 0.98, width: 1.5 },
  ],
  sheath: {
    blue: "85, 200, 255",
    blueCore: "210, 245, 255",
    violet: "225, 125, 255",
    violetCore: "248, 220, 255",
  },
  steps: 8,
  violetShare: 0.42,
} as const;
export const AURA = [
  [5, 0.05],
  [3.3, 0.11],
  [2.1, 0.22],
  [1.35, 0.42],
] as const;
export const AURA_BODY = [
  [13, 0.08],
  [7, 0.14],
] as const;
export const AURA_RGB = {
  blue: "110, 215, 255",
  magenta: "235, 140, 255",
  violet: "195, 165, 255",
} as const;
export const BOLT_WIDTH = { root: 1.25, tip: 0.32 } as const;
export const JAG_MS = { max: 80, min: 45 } as const;
export const STROBE = { chance: 0.3, max: 34, min: 17 } as const;
export const BODY_LIGHT = { opacity: 0.32, radius: 34 } as const;
export const CAR_LIGHT_TINT = {
  cold: [170, 222, 255],
  rim: [95, 190, 255],
} as const;
export const CAR_LIGHT_GAIN = { orb: 0.6, rim: 0.45, slice: 0.65 } as const;
export const RIM_BOLTS = 3;
export const SLICE_LIGHT = { opacity: 0.35, radius: 85 } as const;
export const SHUTTER_MS = 16;
export const MAX_BLUR_PX = 90;
export const BLUR_SHARE_PX = { from: 6, full: 16 } as const;
export const SURGE_SECONDS = 0.2;
export const TRACKS = {
  front: 0.21,
  rear: 0.79,
  rows: [0.2, 0.94],
} as const;
export const GLARE_MS = 120;
export const SKID_FADE_MS = 1600;
export const FLASH_ROOM = { x: 480, y: 210 } as const;
export const LANDING_BOLTS = 4;
export const LANDING_ARC_PX = { max: 45, min: 25 } as const;
export const GLOW = {
  bolts: { color: [0.32, 0.58, 1], max: 1.1, perArc: 0.2, z: 34 },
  fire: { color: [1, 0.52, 0.2], strength: 1.4, z: 20 },
  flash: { color: [0.85, 0.92, 1], strength: 2.4, z: 80 },
  plasma: { color: [0.38, 0.72, 1] },
} as const;
export const DIM_SIZE_PX = 40_000;
export const MAX_TRAILS = 2;
export const SHADER_DENSITY = 0.75;
