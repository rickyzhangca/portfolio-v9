import floorManifest from "@/assets/moss-world/floor.json";

import type { MossFloorV3Manifest } from "./moss-floor-types";

/** Fallback v3 geometry used if `floor.json` on disk has not yet upgraded to v3. */
export const DEFAULT_MOSS_FLOOR_V3: MossFloorV3Manifest = {
  encoding: {
    maxShade: 1.25,
    maxSun: 4.8,
  },
  ipad: {
    bodyHalf: [350.75, 271.12],
    glassCornerPx: 40.5,
    glassHalf: [347.5, 267.9],
    mask: {
      file: "ipad-mask.webp",
      rect: [690, 490, 1430, 1070],
    },
    rotationDeg: 0,
    screenCornerPx: 12.0,
    screenHalf: [326.25, 246.62],
    x: 1200,
    y: 800,
  },
  metersPerPx: 0.0004,
  sun: {
    azimuthDeg: 135,
    color: [1.0, 0.93, 0.8],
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
  world: {
    height: 1600,
    width: 2400,
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const tuple2 = (
  value: unknown,
  fallback: readonly [number, number]
): readonly [number, number] =>
  Array.isArray(value) && value.length >= 2
    ? [finiteOr(value[0], fallback[0]), finiteOr(value[1], fallback[1])]
    : fallback;

const tuple3 = (
  value: unknown,
  fallback: readonly [number, number, number]
): readonly [number, number, number] =>
  Array.isArray(value) && value.length >= 3
    ? [
        finiteOr(value[0], fallback[0]),
        finiteOr(value[1], fallback[1]),
        finiteOr(value[2], fallback[2]),
      ]
    : fallback;

const tuple4 = (
  value: unknown,
  fallback: readonly [number, number, number, number]
): readonly [number, number, number, number] =>
  Array.isArray(value) && value.length >= 4
    ? [
        finiteOr(value[0], fallback[0]),
        finiteOr(value[1], fallback[1]),
        finiteOr(value[2], fallback[2]),
        finiteOr(value[3], fallback[3]),
      ]
    : fallback;

/**
 * Normalizes a raw `floor.json` payload into a `MossFloorV3Manifest`, falling
 * back cleanly to `DEFAULT_MOSS_FLOOR_V3` if `version !== 3`.
 */
export const normalizeMossFloorManifest = (
  raw: unknown
): MossFloorV3Manifest => {
  if (!isRecord(raw) || raw.version !== 3) {
    return DEFAULT_MOSS_FLOOR_V3;
  }

  const d = DEFAULT_MOSS_FLOOR_V3;
  const world = isRecord(raw.world) ? raw.world : {};
  const textures = isRecord(raw.textures) ? raw.textures : {};
  const encoding = isRecord(raw.encoding) ? raw.encoding : {};
  const sun = isRecord(raw.sun) ? raw.sun : {};
  const ipad = isRecord(raw.ipad) ? raw.ipad : {};

  let { mask } = d.ipad;
  if (ipad.mask === null) {
    mask = null;
  } else if (isRecord(ipad.mask) && typeof ipad.mask.file === "string") {
    mask = {
      file: ipad.mask.file,
      rect: tuple4(ipad.mask.rect, d.ipad.mask?.rect ?? [690, 490, 1430, 1070]),
    };
  }

  return {
    encoding: {
      maxShade: finiteOr(encoding.maxShade, d.encoding.maxShade),
      maxSun: finiteOr(encoding.maxSun, d.encoding.maxSun),
    },
    ipad: {
      bodyHalf: tuple2(ipad.bodyHalf, d.ipad.bodyHalf),
      glassCornerPx: finiteOr(ipad.glassCornerPx, d.ipad.glassCornerPx),
      glassHalf: tuple2(ipad.glassHalf, d.ipad.glassHalf),
      mask,
      rotationDeg: finiteOr(ipad.rotationDeg, d.ipad.rotationDeg),
      screenCornerPx: finiteOr(ipad.screenCornerPx, d.ipad.screenCornerPx),
      screenHalf: tuple2(ipad.screenHalf, d.ipad.screenHalf),
      x: finiteOr(ipad.x, d.ipad.x),
      y: finiteOr(ipad.y, d.ipad.y),
    },
    metersPerPx: finiteOr(raw.metersPerPx, d.metersPerPx),
    sun: {
      azimuthDeg: finiteOr(sun.azimuthDeg, d.sun.azimuthDeg),
      color: tuple3(sun.color, d.sun.color),
      elevationDeg: finiteOr(sun.elevationDeg, d.sun.elevationDeg),
      screenDir: tuple2(sun.screenDir, d.sun.screenDir),
      solarAngleDeg: finiteOr(sun.solarAngleDeg, d.sun.solarAngleDeg),
    },
    texelsPerPx: finiteOr(raw.texelsPerPx, d.texelsPerPx),
    textures: {
      preview:
        typeof textures.preview === "string"
          ? textures.preview
          : d.textures.preview,
      shade:
        typeof textures.shade === "string" ? textures.shade : d.textures.shade,
      sun: typeof textures.sun === "string" ? textures.sun : d.textures.sun,
      texHeight: finiteOr(textures.texHeight, d.textures.texHeight),
      texWidth: finiteOr(textures.texWidth, d.textures.texWidth),
    },
    version: 3,
    world: {
      height: finiteOr(world.height, d.world.height),
      width: finiteOr(world.width, d.world.width),
    },
  };
};

export const MOSS_FLOOR: MossFloorV3Manifest =
  normalizeMossFloorManifest(floorManifest);
