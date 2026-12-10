import floorManifest from "@/assets/moss-world/floor.json";

/**
 * Moss World v3's forest floor, seen straight down like the desk. Geometry comes
 * from `floor.json` (version 3), written by `tools/blender/moss-floor-bake.py`;
 * this module keeps camera framing, focal-point zoom, world-bounds clamping,
 * and iPad screen hit-testing pure so the renderer, component, and tests agree.
 *
 * World px: +x right, +y down, origin at the top-left of the 2400 x 1600 world.
 * At scale 1 one world px is one CSS px.
 */

export interface MossFloorIpadMask {
  file: string;
  rect: readonly [number, number, number, number];
}

export interface MossFloorIpad {
  bodyHalf: readonly [number, number];
  glassCornerPx: number;
  glassHalf: readonly [number, number];
  mask: MossFloorIpadMask | null;
  rotationDeg: number;
  screenCornerPx: number;
  screenHalf: readonly [number, number];
  x: number;
  y: number;
}

export interface MossFloorV3Manifest {
  encoding: {
    maxShade: number;
    maxSun: number;
  };
  ipad: MossFloorIpad;
  metersPerPx: number;
  sun: {
    azimuthDeg: number;
    color: readonly [number, number, number];
    elevationDeg: number;
    screenDir: readonly [number, number];
    solarAngleDeg: number;
  };
  texelsPerPx: number;
  textures: {
    preview: string;
    shade: string;
    sun: string;
    texHeight: number;
    texWidth: number;
  };
  version: 3;
  world: {
    height: number;
    width: number;
  };
}

export type MossFloorManifest = MossFloorV3Manifest;

export interface MossCamera {
  /** World px at the viewport's centre. */
  centerX: number;
  centerY: number;
  /** Zoom multiplier relative to `getBaseMossScale` (1.0 = default resting view). */
  zoom: number;
}

export interface MossIpadScreenHit {
  /** 0..1 across the active screen, left to right. */
  u: number;
  /** 0..1 down the active screen, top to bottom. */
  v: number;
}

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
    screenCornerPx: 16.0,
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

/** Below this CSS width the HUD sits under the iPad rather than beside it. */
export const MOSS_NARROW_VIEWPORT = 900;
/** Resting world span on desktop so the level iPad pairs cleanly with the right-side info column. */
const WIDE_FIT_WIDTH = 1440;
const WIDE_FIT_HEIGHT = 860;
/** Resting world span on narrow viewports so the iPad fits comfortably above the HUD. */
const NARROW_FIT_WIDTH = 820;
const NARROW_FIT_HEIGHT = 1080;
/** Where the iPad's centre lands in resting view, as a fraction of viewport size. */
export const MOSS_WIDE_ANCHOR = { x: 0.37, y: 0.48 } as const;
export const MOSS_NARROW_ANCHOR = { x: 0.5, y: 0.36 } as const;
/** Minimum allowed zoom floor (further raised if aspect ratio needs more to cover the world). */
export const MOSS_MIN_ZOOM_FLOOR = 0.66;
/** Maximum allowed zoom multiplier over `getBaseMossScale`. */
export const MOSS_MAX_ZOOM = 1.45;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const safeDim = (value: number): number =>
  Number.isFinite(value) && value > 0 ? value : 1;

/** Minimum CSS px per world px required so the viewport never exceeds world bounds. */
export const getMinCoverScale = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  return Math.max(vw / floor.world.width, vh / floor.world.height);
};

/**
 * Resting CSS px per world px (`zoom = 1.0`).
 * On wide viewports (`>= 900px`) fits ~1480 x 920 world px (iPad ~47% of viewport
 * width), while always staying at or above the world-cover minimum so zero
 * out-of-bounds margins ever appear.
 */
export const getBaseMossScale = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const isNarrow = vw < MOSS_NARROW_VIEWPORT;
  const fitWidth = isNarrow ? NARROW_FIT_WIDTH : WIDE_FIT_WIDTH;
  const fitHeight = isNarrow ? NARROW_FIT_HEIGHT : WIDE_FIT_HEIGHT;
  const fit = Math.min(vw / fitWidth, vh / fitHeight);
  return Math.max(fit, getMinCoverScale(vw, vh, floor));
};

/** Minimum safe zoom factor for a viewport so zooming out never exposes black borders. */
export const getMinMossZoom = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number => {
  const baseScale = getBaseMossScale(viewportWidth, viewportHeight, floor);
  const minCover = getMinCoverScale(viewportWidth, viewportHeight, floor);
  return clamp(
    Math.max(MOSS_MIN_ZOOM_FLOOR, minCover / baseScale),
    MOSS_MIN_ZOOM_FLOOR,
    MOSS_MAX_ZOOM
  );
};

/** Effective CSS px per world px for a camera state. */
export const getMossCameraScale = (
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): number =>
  camera.zoom * getBaseMossScale(viewportWidth, viewportHeight, floor);

/** Clamps zoom to `[minZoom, MAX_ZOOM]` and camera bounds strictly inside `[0, world]`. */
export const clampMossCamera = (
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const baseScale = getBaseMossScale(vw, vh, floor);
  const minZoom = getMinMossZoom(vw, vh, floor);
  const zoom = clamp(
    Number.isFinite(camera.zoom) ? camera.zoom : 1,
    minZoom,
    MOSS_MAX_ZOOM
  );
  const scale = zoom * baseScale;
  const halfW = vw / (2 * scale);
  const halfH = vh / (2 * scale);
  const { height, width } = floor.world;
  const rawX = Number.isFinite(camera.centerX) ? camera.centerX : width / 2;
  const rawY = Number.isFinite(camera.centerY) ? camera.centerY : height / 2;
  const centerX =
    halfW >= width / 2 ? width / 2 : clamp(rawX, halfW, width - halfW);
  const centerY =
    halfH >= height / 2 ? height / 2 : clamp(rawY, halfH, height - halfH);
  return { centerX, centerY, zoom };
};

/**
 * Default resting camera (`zoom = 1.0`): frames the iPad at `(0.42, 0.48)` on
 * desktop so the bottom-right HUD rests over clear mossy basalt, and at
 * `(0.50, 0.36)` on narrow screens above the bottom HUD.
 */
export const getDefaultMossCamera = (
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const baseScale = getBaseMossScale(vw, vh, floor);
  const anchor =
    vw < MOSS_NARROW_VIEWPORT ? MOSS_NARROW_ANCHOR : MOSS_WIDE_ANCHOR;
  const centerX = floor.ipad.x + ((0.5 - anchor.x) * vw) / baseScale;
  const centerY = floor.ipad.y + ((0.5 - anchor.y) * vh) / baseScale;
  return clampMossCamera({ centerX, centerY, zoom: 1 }, vw, vh, floor);
};

/**
 * Focal-point zoom: keeps the world point currently under `(cursorX, cursorY)`
 * pinned under the cursor while transitioning to `nextZoom`, then clamps strictly
 * inside world bounds.
 */
export const zoomMossCameraAtPoint = (
  camera: MossCamera,
  nextZoom: number,
  cursorX: number,
  cursorY: number,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const baseScale = getBaseMossScale(vw, vh, floor);
  const minZoom = getMinMossZoom(vw, vh, floor);
  const curZoom = clamp(
    Number.isFinite(camera.zoom) ? camera.zoom : 1,
    minZoom,
    MOSS_MAX_ZOOM
  );
  const targetZoom = clamp(
    Number.isFinite(nextZoom) ? nextZoom : curZoom,
    minZoom,
    MOSS_MAX_ZOOM
  );
  const oldScale = curZoom * baseScale;
  const newScale = targetZoom * baseScale;
  const worldX = camera.centerX + (cursorX - vw / 2) / oldScale;
  const worldY = camera.centerY + (cursorY - vh / 2) / oldScale;
  const nextCenterX = worldX - (cursorX - vw / 2) / newScale;
  const nextCenterY = worldY - (cursorY - vh / 2) / newScale;
  return clampMossCamera(
    { centerX: nextCenterX, centerY: nextCenterY, zoom: targetZoom },
    vw,
    vh,
    floor
  );
};

/** Pans the camera by a pointer drag delta in CSS px, clamped to world bounds. */
export const panMossCameraByScreenDelta = (
  camera: MossCamera,
  deltaScreenX: number,
  deltaScreenY: number,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossCamera => {
  const scale = getMossCameraScale(
    camera,
    viewportWidth,
    viewportHeight,
    floor
  );
  return clampMossCamera(
    {
      centerX: camera.centerX - deltaScreenX / scale,
      centerY: camera.centerY - deltaScreenY / scale,
      zoom: camera.zoom,
    },
    viewportWidth,
    viewportHeight,
    floor
  );
};

/** Maps a viewport CSS px coordinate to world px. */
export const viewportToWorld = (
  x: number,
  y: number,
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): { x: number; y: number } => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const scale = getMossCameraScale(camera, vw, vh, floor);
  return {
    x: camera.centerX + (x - vw / 2) / scale,
    y: camera.centerY + (y - vh / 2) / scale,
  };
};

/** Maps a world px coordinate to viewport CSS px. */
export const worldToViewport = (
  worldX: number,
  worldY: number,
  camera: MossCamera,
  viewportWidth: number,
  viewportHeight: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): { x: number; y: number } => {
  const vw = safeDim(viewportWidth);
  const vh = safeDim(viewportHeight);
  const scale = getMossCameraScale(camera, vw, vh, floor);
  return {
    x: vw / 2 + (worldX - camera.centerX) * scale,
    y: vh / 2 + (worldY - camera.centerY) * scale,
  };
};

/** Transforms a world point into the iPad's unrotated local frame (px from centre). */
export const toIpadLocal = (
  ipad: Pick<MossFloorIpad, "rotationDeg" | "x" | "y">,
  x: number,
  y: number
): { x: number; y: number } => {
  const angle = (ipad.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - ipad.x;
  const dy = y - ipad.y;
  // Clockwise screen rotation (+y down).
  return {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  };
};

/** Signed distance to a centered rounded rectangle (negative inside, positive outside). */
export const sdRoundRect = (
  x: number,
  y: number,
  halfW: number,
  halfH: number,
  radius: number
): number => {
  const r = clamp(radius, 0, Math.min(halfW, halfH));
  const qx = Math.abs(x) - (halfW - r);
  const qy = Math.abs(y) - (halfH - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
};

/**
 * Tests whether `(worldX, worldY)` lands inside the single iPad Pro's active
 * rounded-rect screen, returning normalized `{ u, v }` in `[0..1]^2` or `null`.
 */
export const hitTestMossIpadScreen = (
  worldX: number,
  worldY: number,
  floor: MossFloorV3Manifest = MOSS_FLOOR
): MossIpadScreenHit | null => {
  const { ipad } = floor;
  const local = toIpadLocal(ipad, worldX, worldY);
  const [halfW, halfH] = ipad.screenHalf;
  if (sdRoundRect(local.x, local.y, halfW, halfH, ipad.screenCornerPx) > 0) {
    return null;
  }
  return {
    u: clamp((local.x + halfW) / (2 * halfW), 0, 1),
    v: clamp((local.y + halfH) / (2 * halfH), 0, 1),
  };
};
