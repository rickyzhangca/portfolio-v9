import type { MossFloorV3Manifest } from "./moss-floor";

export const FLOOR: MossFloorV3Manifest = {
  encoding: { maxShade: 1.25, maxSun: 4.8 },
  ipad: {
    bodyHalf: [350.75, 271.12],
    glassCornerPx: 40.5,
    glassHalf: [347.5, 267.9],
    mask: {
      file: "ipad-mask.webp",
      rect: [690, 490, 1430, 1070],
    },
    rotationDeg: -2.2,
    screenCornerPx: 16,
    screenHalf: [326.25, 246.62],
    x: 1060,
    y: 780,
  },
  metersPerPx: 0.0004,
  sun: {
    azimuthDeg: 135,
    color: [1, 0.93, 0.8],
    elevationDeg: 52,
    screenDir: [-Math.SQRT1_2, -Math.SQRT1_2],
    solarAngleDeg: 0.53,
  },
  texelsPerPx: 2.4,
  textures: {
    preview: "moss-preview.webp",
    shade: "moss-shade.webp",
    sun: "moss-sun.webp",
    texHeight: 3840,
    texWidth: 5760,
  },
  version: 3,
  world: { height: 1600, width: 2400 },
};
