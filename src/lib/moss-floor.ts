import floorManifest from "@/assets/moss-world/floor.json";

/**
 * Moss World's forest floor, seen straight down like the desk. Geometry comes
 * from `floor.json`, written by `tools/blender/moss-floor-bake.py`; this module
 * keeps the camera, scroll and hit-testing math pure so the renderer, the
 * component and the tests agree.
 *
 * World px: +x right, +y down, origin at the strip's top-left. At scale 1 one
 * world px is one CSS px.
 */

export interface MossFloorTile {
  file: string;
  height: number;
  y: number;
}

export interface MossFloorStation {
  bodyHalf: readonly [number, number];
  mask: {
    file: string;
    rect: readonly [number, number, number, number];
  } | null;
  rotationDeg: number;
  screenHalf: readonly [number, number];
  x: number;
  y: number;
}

export interface MossFloorManifest {
  encoding: { maxRatio: number; maxSky: number };
  sun: {
    color: readonly [number, number, number];
    elevationDeg: number;
    screenDir: readonly [number, number];
    skyColor: readonly [number, number, number];
  };
  texelsPerPx: number;
  tile: { height: number; texHeight: number; texWidth: number };
  tiles: readonly MossFloorTile[];
  stations: readonly MossFloorStation[];
  world: { firstY: number; height: number; pitch: number; width: number };
}

export const MOSS_FLOOR = floorManifest as unknown as MossFloorManifest;

export interface MossCamera {
  /** World px at the viewport's centre. */
  centerX: number;
  centerY: number;
  /** CSS px per world px. */
  scale: number;
}

export interface MossScreenPoint {
  stationIndex: number;
  /** 0..1 across the screen, left to right. */
  u: number;
  /** 0..1 down the screen, top to bottom. */
  v: number;
}

/** Below this width the HUD sits under the iPad rather than beside it. */
const NARROW_VIEWPORT = 900;
/** World px a wide viewport shows across (the iPad is ~780 px). */
const WIDE_FIT_WIDTH = 1500;
/** World px a narrow viewport shows across: the iPad plus a little moss. */
const NARROW_FIT_WIDTH = 860;
/** World px a viewport shows top to bottom at most. */
const FIT_HEIGHT = 880;
/** Where the active iPad's centre lands, as a share of the viewport. */
const WIDE_ANCHOR = { x: 0.43, y: 0.47 } as const;
const NARROW_ANCHOR = { x: 0.5, y: 0.38 } as const;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** CSS px per world px for a viewport: the iPad fits, the strip fills the width. */
export const getMossFloorScale = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorManifest = MOSS_FLOOR
): number => {
  const fitWidth =
    viewportWidth < NARROW_VIEWPORT ? NARROW_FIT_WIDTH : WIDE_FIT_WIDTH;
  const fit = Math.min(viewportWidth / fitWidth, viewportHeight / FIT_HEIGHT);
  return Math.max(fit, viewportWidth / floor.world.width);
};

/** Scroll distance (CSS px) between stations, so the moss moves 1:1 with a scroll. */
export const getMossStationScrollStep = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorManifest = MOSS_FLOOR
): number =>
  Math.max(
    1,
    Math.round(
      floor.world.pitch *
        getMossFloorScale(viewportWidth, viewportHeight, floor)
    )
  );

const stationAt = (
  progress: number,
  floor: MossFloorManifest
): { x: number; y: number } => {
  const last = floor.stations.length - 1;
  const p = clamp(progress, 0, last);
  const i = Math.min(last - 1, Math.floor(p));
  const t = p - Math.max(0, i);
  const a = floor.stations[Math.max(0, i)];
  const b = floor.stations[Math.min(last, i + 1)] ?? a;
  // Smooth the sideways drift between iPads so the camera eases over.
  const s = t * t * (3 - 2 * t);
  return {
    x: a.x + (b.x - a.x) * s,
    y: floor.world.firstY + p * floor.world.pitch,
  };
};

/** Camera for a continuous station position (0 = first iPad). */
export const getMossCamera = (
  progress: number,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorManifest = MOSS_FLOOR
): MossCamera => {
  const scale = getMossFloorScale(viewportWidth, viewportHeight, floor);
  const anchor = viewportWidth < NARROW_VIEWPORT ? NARROW_ANCHOR : WIDE_ANCHOR;
  const station = stationAt(progress, floor);
  const halfWidth = viewportWidth / (2 * scale);
  const halfHeight = viewportHeight / (2 * scale);
  const desiredX = station.x + ((0.5 - anchor.x) * viewportWidth) / scale;
  const desiredY = station.y + ((0.5 - anchor.y) * viewportHeight) / scale;
  const { height, width } = floor.world;
  const centerX =
    halfWidth >= width / 2
      ? width / 2
      : clamp(desiredX, halfWidth, width - halfWidth);
  const centerY =
    halfHeight >= height / 2
      ? height / 2
      : clamp(desiredY, halfHeight, height - halfHeight);
  return { centerX, centerY, scale };
};

/** World px under a viewport point (CSS px). */
export const viewportToWorld = (
  x: number,
  y: number,
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } => ({
  x: camera.centerX + (x - viewportWidth / 2) / camera.scale,
  y: camera.centerY + (y - viewportHeight / 2) / camera.scale,
});

/** Station-local coordinates of a world point (unrotated, px from the iPad centre). */
export const toStationLocal = (
  station: MossFloorStation,
  x: number,
  y: number
): { x: number; y: number } => {
  const angle = (station.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - station.x;
  const dy = y - station.y;
  // The bake turns each iPad by `rotationDeg` clockwise on screen (+y down).
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
};

/** Which screen, if any, lies under a world point. */
export const hitTestMossScreen = (
  x: number,
  y: number,
  floor: MossFloorManifest = MOSS_FLOOR
): MossScreenPoint | null => {
  for (let index = 0; index < floor.stations.length; index += 1) {
    const station = floor.stations[index];
    const local = toStationLocal(station, x, y);
    const [halfW, halfH] = station.screenHalf;
    if (Math.abs(local.x) <= halfW && Math.abs(local.y) <= halfH) {
      return {
        stationIndex: index,
        u: (local.x + halfW) / (2 * halfW),
        v: (local.y + halfH) / (2 * halfH),
      };
    }
  }
  return null;
};

/** Tiles a camera needs, nearest first, with `marginPx` world px of look-ahead. */
export const getVisibleMossTiles = (
  camera: MossCamera,
  viewportHeight: number,
  marginPx: number,
  floor: MossFloorManifest = MOSS_FLOOR
): number[] => {
  const half = viewportHeight / (2 * camera.scale) + marginPx;
  const top = camera.centerY - half;
  const bottom = camera.centerY + half;
  const out: number[] = [];
  floor.tiles.forEach((tile, index) => {
    if (tile.y + tile.height > top && tile.y < bottom) {
      out.push(index);
    }
  });
  return out.sort(
    (a, b) =>
      Math.abs(floor.tiles[a].y + floor.tiles[a].height / 2 - camera.centerY) -
      Math.abs(floor.tiles[b].y + floor.tiles[b].height / 2 - camera.centerY)
  );
};
