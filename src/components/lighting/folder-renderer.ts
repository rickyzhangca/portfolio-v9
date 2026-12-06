import folioMapsUrl from "@/assets/folders/folder-folio-maps.webp?no-inline";
import frostLightmapUrl from "@/assets/folders/folder-frost-lightmap.webp?no-inline";
import frostMapsUrl from "@/assets/folders/folder-frost-maps.webp?no-inline";
import frostPrtUrl from "@/assets/folders/folder-frost-prt.webp?no-inline";
import type {
  BoardGlow,
  CoverLogoFinish,
  FolderMaterial,
  FolderOptics,
} from "@/cards/registry";
import { FOLDER_SHAPE_PATH, FOLDER_SHAPE_SIZE } from "@/lib/folder-shape";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import shaderSource from "./folder-shader.wgsl?raw";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTexture,
  createMipmappedTextureArray,
  createQuadPipeline,
  getFrameEncoder,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

/** Header floats before StudioRig (24 × vec4f = 96 floats). */
const FOLDER_HEADER_FLOATS = 96;
const FOLDER_CARD_INV_OFFSET = 68;
const FOLDER_HINGE_OFFSET = 92;
const FOLDER_RIG_OFFSET = FOLDER_HEADER_FLOATS;
const FOLDER_CASTERS_OFFSET = FOLDER_RIG_OFFSET + STUDIO_RIG_FLOATS;
const FOLDER_FLOATS = FOLDER_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

/** Maximum live DOM-synchronized card layers tracked in `innerCards`. */
const MAX_LIVE_CARDS = 3;
/** Canonical hue/saturation of `folder-frost-lightmap.webp` (Cycles V4 bake). */
const LIGHTMAP_BASE_HUE_DEG = 188;
const LIGHTMAP_BASE_SAT = 0.45;
/** 6 directional ring lights + 45° softbox + Cycles wide-reach studio lightmap. */
const PRT_TILES = 8;
/** Pre-baked static surface map & Pass 1 inner-composite density per local px. */
const BAKE_DENSITY = 2;
/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const RENDER_TARGET_USAGE = 0x14;
/** Logo texels per local px: crisp at the camera's closest zoom. */
const LOGO_DENSITY = 3;
/** Canonical raster dimensions for each layer of `innerCards`. */
const PROJECT_CARD_LAYER_PX = 420;
const ARTICLE_CARD_LAYER_W = 360;
const ARTICLE_CARD_LAYER_H = 540;
/** Transparent margin around the outline, so its blur fades to nothing. */
const SHAPE_MARGIN = 64;
/** Coverage texels per local px. */
const SHAPE_DENSITY = 2;
/** Blur radii (standard deviations) of the outline, in local px. */
const BEVEL_BLUR = 1.5;
const BULGE_BLUR = 18;
/** Glow texels per local px: the glows are smooth gradients. */
const GLOW_DENSITY = 0.5;
/** How brightly the board's glows answer the lamp. */
const GLOW_RESPONSE = 1.4;
/** Seam texels per local px: the thread is about a pixel wide. */
const SEAM_DENSITY = 3;
const SEAM = {
  dash: 3.2,
  gap: 2.2,
  groove: 2.4,
  height: 326,
  radius: 2.5,
  thread: 1.15,
  width: 206,
  x: 22,
  y: 7,
} as const;

const HEX_COLOR = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu;
const WHITESPACE_SPLIT = /\s+/u;
const TRANSFORM_FN_RE = /([a-z0-9]+)\(([^)]*)\)/giu;
const ARG_SPLIT_RE = /[\s,]+/u;

interface MaterialLook {
  broad: readonly [number, number];
  rim: { back?: number; height: number; strength: number };
  shade: readonly [number, number];
  sharp: readonly [number, number];
  sparkle?: number;
  surface: number;
  tint?: number;
}

const MATERIALS: Record<FolderMaterial, MaterialLook> = {
  cardstock: {
    broad: [5, 0.03],
    rim: { height: 1, strength: 0.1 },
    shade: [1.3, 0.97],
    sharp: [1, 0],
    surface: 0,
  },
  silicone: {
    broad: [18, 0.2],
    rim: { height: 1.8, strength: 0.09 },
    shade: [0.65, 0.985],
    sharp: [60, 0.04],
    surface: 1,
  },
  "frosted-metal": {
    broad: [10, 0.16],
    rim: { height: 0.7, strength: 0.5 },
    shade: [0.8, 0.96],
    sharp: [30, 0.04],
    sparkle: 0.1,
    surface: 2,
    tint: 0.35,
  },
  glass: {
    broad: [9, 0.05],
    rim: { back: 0.3, height: 1.1, strength: 0.55 },
    shade: [1.1, 0.95],
    sharp: [42, 0.04],
    surface: 3,
    tint: 0.3,
  },
  leather: {
    broad: [9, 0.07],
    rim: { height: 1.4, strength: 0.12 },
    shade: [1.2, 0.97],
    sharp: [30, 0.03],
    surface: 4,
  },
  kraft: {
    broad: [4, 0.06],
    rim: { height: 1, strength: 0.12 },
    shade: [1.4, 0.97],
    sharp: [1, 0],
    surface: 5,
  },
  "frosted-poly": {
    broad: [14, 0.13],
    rim: { back: 0.26, height: 1.2, strength: 0.36 },
    shade: [0.95, 0.97],
    sharp: [48, 0.04],
    surface: 6,
    tint: 0.25,
  },
};

const SURFACE_MAX_SLOPE: Record<FolderMaterial, number> = {
  cardstock: 0.25,
  "frosted-metal": 0.1,
  "frosted-poly": 0.12,
  glass: 0.06,
  kraft: 0.3,
  leather: 1.2,
  silicone: 0.15,
};

interface LogoFinishParams {
  glow: number;
  gloss: number;
  lightness: number;
  metal: number;
  relief: number;
  shininess: number;
  tint: number;
}

/** Kept in the lazy renderer module so Home's initial JS stays within budget. */
const LOGO_FINISHES: Record<CoverLogoFinish, LogoFinishParams> = {
  deboss: {
    gloss: 0.04,
    glow: 0,
    lightness: 1,
    metal: 0,
    relief: -1.5,
    shininess: 10,
    tint: 0,
  },
  // Foil is pressed into the sheet as it is stamped: a shallow deboss.
  foil: {
    gloss: 0.55,
    glow: 0,
    lightness: 0,
    metal: 0,
    relief: -0.25,
    shininess: 60,
    tint: 1,
  },
  glass: {
    gloss: 0.45,
    glow: 0.9,
    lightness: 0,
    metal: 0,
    relief: 0.6,
    shininess: 140,
    tint: 0.4,
  },
  "hot-foil": {
    gloss: 0,
    glow: 0,
    lightness: 0,
    metal: 1,
    relief: -0.4,
    shininess: 1,
    tint: 1,
  },
  print: {
    gloss: 0.06,
    glow: 0,
    lightness: 0,
    metal: 0,
    relief: 0.08,
    shininess: 10,
    tint: 0,
  },
};

const hexToTintRgb = (
  hex: string | undefined
): readonly [number, number, number] => {
  const match = hex?.match(HEX_COLOR);
  if (!match) {
    return [1, 1, 1];
  }
  const r = Number.parseInt(match[1], 16);
  const g = Number.parseInt(match[2], 16);
  const b = Number.parseInt(match[3], 16);
  const peak = Math.max(r, g, b, 1);
  return [r / peak, g / peak, b / peak];
};

const hexToSrgb = (
  hex: string | undefined
): readonly [number, number, number] => {
  const match = hex?.match(HEX_COLOR);
  if (!match) {
    return [1, 1, 1];
  }
  return [
    Number.parseInt(match[1], 16) / 255,
    Number.parseInt(match[2], 16) / 255,
    Number.parseInt(match[3], 16) / 255,
  ];
};

const rgbToHsl = (
  r: number,
  g: number,
  b: number
): [number, number, number] => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) * 0.5;
  if (d <= 1e-6) {
    return [0, 0, l];
  }
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) {
    h = ((((g - b) / d) % 6) + 6) % 6;
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return [h * 60, s, l];
};

type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const hueMatrix = (angleDeg: number): Mat3 => {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    0.213 + 0.787 * c - 0.213 * s,
    0.715 - 0.715 * c - 0.715 * s,
    0.072 - 0.072 * c + 0.928 * s,
    0.213 - 0.213 * c + 0.143 * s,
    0.715 + 0.285 * c + 0.14 * s,
    0.072 - 0.072 * c - 0.283 * s,
    0.213 - 0.213 * c - 0.787 * s,
    0.715 - 0.715 * c + 0.715 * s,
    0.072 + 0.928 * c + 0.072 * s,
  ];
};

const satMatrix = (sat: number): Mat3 => [
  0.213 + 0.787 * sat,
  0.715 - 0.715 * sat,
  0.072 - 0.072 * sat,
  0.213 - 0.213 * sat,
  0.715 + 0.285 * sat,
  0.072 - 0.072 * sat,
  0.213 - 0.213 * sat,
  0.715 - 0.715 * sat,
  0.072 + 0.928 * sat,
];

const mulMat3 = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];

/**
 * Computes the row-major 3×3 color matrix transforming the canonical `188° / 0.45`
 * Cycles `步光` lightmap (`folder-frost-lightmap.webp`) into `tintHex`'s hue &
 * saturation while preserving neutral ivory spine highlights (`[v, v, v] -> [v, v, v]`).
 */
export const computeLightmapColorMatrix = (
  tintHex: string | undefined
): Mat3 => {
  const [r, g, b] = hexToSrgb(tintHex);
  const [tintHue, tintSat] = rgbToHsl(r, g, b);
  const hueDelta = tintHue - LIGHTMAP_BASE_HUE_DEG;
  const satScale = Math.min(1.6, tintSat / LIGHTMAP_BASE_SAT);
  return mulMat3(hueMatrix(hueDelta), satMatrix(satScale));
};

// ---------------------------------------------------------------------------
// Zero-reflow CSS 2D transform parser & live card inverse matrix extractor
// ---------------------------------------------------------------------------

/** 2D affine matrix [a, b, c, d, tx, ty] mapping (x, y) -> (a*x+c*y+tx, b*x+d*y+ty). */
type Affine2D = readonly [number, number, number, number, number, number];

const IDENTITY_2D: Affine2D = [1, 0, 0, 1, 0, 0];

const mulAffine2D = (l: Affine2D, r: Affine2D): Affine2D => [
  l[0] * r[0] + l[2] * r[1],
  l[1] * r[0] + l[3] * r[1],
  l[0] * r[2] + l[2] * r[3],
  l[1] * r[2] + l[3] * r[3],
  l[0] * r[4] + l[2] * r[5] + l[4],
  l[1] * r[4] + l[3] * r[5] + l[5],
];

const parseAngleRad = (raw: string): number => {
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) {
    return 0;
  }
  const lower = raw.trim().toLowerCase();
  if (lower.endsWith("rad")) {
    return value;
  }
  if (lower.endsWith("turn")) {
    return value * Math.PI * 2;
  }
  return (value * Math.PI) / 180;
};

/** Parses an inline CSS `style.transform` string into a 2D affine matrix around top-left `(0, 0)`. */
export const parseCssTransform2D = (transform: string): Affine2D => {
  const trimmed = transform.trim();
  if (!trimmed || trimmed === "none") {
    return IDENTITY_2D;
  }
  let m: Affine2D = IDENTITY_2D;
  TRANSFORM_FN_RE.lastIndex = 0;
  let match = TRANSFORM_FN_RE.exec(trimmed);
  while (match !== null) {
    const fn = (match[1] ?? "").toLowerCase();
    const args = (match[2] ?? "").trim().split(ARG_SPLIT_RE).filter(Boolean);
    const num = (i: number, fallback = 0) => {
      const parsed = Number.parseFloat(args[i] ?? "");
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    switch (fn) {
      case "translate":
      case "translate3d":
        m = mulAffine2D(m, [1, 0, 0, 1, num(0), num(1)]);
        break;
      case "translatex":
        m = mulAffine2D(m, [1, 0, 0, 1, num(0), 0]);
        break;
      case "translatey":
        m = mulAffine2D(m, [1, 0, 0, 1, 0, num(0)]);
        break;
      case "scale":
      case "scale3d": {
        const sx = num(0, 1);
        const sy = args.length > 1 ? num(1, 1) : sx;
        m = mulAffine2D(m, [sx, 0, 0, sy, 0, 0]);
        break;
      }
      case "scalex":
        m = mulAffine2D(m, [num(0, 1), 0, 0, 1, 0, 0]);
        break;
      case "scaley":
        m = mulAffine2D(m, [1, 0, 0, num(0, 1), 0, 0]);
        break;
      case "rotate":
      case "rotatez": {
        const rad = parseAngleRad(args[0] ?? "0");
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        m = mulAffine2D(m, [c, s, -s, c, 0, 0]);
        break;
      }
      case "rotatey":
        // Seen straight on, a turn about the vertical axis foreshortens x.
        m = mulAffine2D(m, [
          Math.cos(parseAngleRad(args[0] ?? "0")),
          0,
          0,
          1,
          0,
          0,
        ]);
        break;
      case "matrix":
        if (args.length >= 6) {
          m = mulAffine2D(m, [
            num(0, 1),
            num(1, 0),
            num(2, 0),
            num(3, 1),
            num(4, 0),
            num(5, 0),
          ]);
        }
        break;
      case "matrix3d":
        if (args.length >= 16) {
          m = mulAffine2D(m, [
            num(0, 1),
            num(1, 0),
            num(4, 0),
            num(5, 1),
            num(12, 0),
            num(13, 0),
          ]);
        }
        break;
      default:
        // Ignore pure-Z transforms (`translateZ`, `scaleZ`, `perspective`).
        break;
    }
    match = TRANSFORM_FN_RE.exec(trimmed);
  }
  return m;
};

const readInlineOpacity = (el: HTMLElement | null): number => {
  if (!el) {
    return 1;
  }
  const raw = el.style.opacity;
  if (raw === "") {
    return 1;
  }
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
};

const parseCardBoxSize = (
  raw: string | undefined
): readonly [number, number] => {
  if (!raw) {
    return [350, 350];
  }
  const parts = raw.split(",");
  const w = Number.parseFloat(parts[0] ?? "");
  const h = Number.parseFloat(parts[1] ?? "");
  return [
    Number.isFinite(w) && w > 0 ? w : 350,
    Number.isFinite(h) && h > 0 ? h : 350,
  ];
};

const readLiveCardElements = (
  stackRootEl: HTMLElement | null
): readonly (HTMLElement | null)[] => {
  if (!stackRootEl) {
    return [null, null, null];
  }
  return [
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="0"]'),
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="1"]'),
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="2"]'),
  ];
};

/**
 * The cover's hover opening: it foreshortens around its spine (`scaleX`,
 * origin at the left edge), so the pocket maps folder px into its own px.
 */
const readCoverOpen = (stackRootEl: HTMLElement | null) =>
  stackRootEl?.querySelector<HTMLElement>("[data-folder-open]") ?? null;

const ROTATE_Y_RE = /rotateY\(\s*(-?[\d.]+)deg\s*\)/iu;

/**
 * How far the cover is open, radians, free edge lifted toward the viewer:
 * Motion writes `rotateY(-10deg)` on `[data-folder-open]` while it springs.
 */
export const readCoverOpenAngle = (coverOpenEl: HTMLElement | null) => {
  const match = ROTATE_Y_RE.exec(coverOpenEl?.style.transform ?? "");
  const degrees = match ? Number.parseFloat(match[1] ?? "0") : 0;
  return Number.isFinite(degrees) ? Math.max(0, (-degrees * Math.PI) / 180) : 0;
};

const buildLiveSignature = (
  cards: readonly (HTMLElement | null)[],
  coverRepulsionEl: HTMLElement | null,
  coverOpenEl: HTMLElement | null = null
): string => {
  let sig = `${coverRepulsionEl?.style.transform ?? ""}~${coverOpenEl?.style.transform ?? ""}`;
  for (let i = 0; i < MAX_LIVE_CARDS; i += 1) {
    const card = cards[i] ?? null;
    if (!card) {
      sig += "|";
      continue;
    }
    const parent = card.parentElement;
    sig += `|${card.dataset.folderCardSize ?? ""};${card.style.transform};${card.style.opacity};${parent?.style.transform ?? ""};${parent?.style.opacity ?? ""}`;
  }
  return sig;
};

export interface LiveCardMatricesResult {
  count: number;
  /** 24 floats = 3 cards × (row0: invA, invC, invTx, opacity; row1: invB, invD, invTy, valid). */
  matrices: Float32Array;
  signature: string;
}

/**
 * Reads `[data-folder-card="0..2"]` inline transforms & opacities (plus repulsion
 * frame offsets) with zero layout reflow and outputs exact inverse 2×3 matrices
 * mapping cover local px `(px, py)` -> card UV `(u, v) ∈ [0..1] × [0..1]`.
 */
export const readLiveCardInverseMatrices = (
  stackRootEl: HTMLElement | null,
  coverRepulsionEl: HTMLElement | null,
  _coverSize?: { height: number; width: number },
  target?: Float32Array
): LiveCardMatricesResult => {
  const matrices = target ?? new Float32Array(MAX_LIVE_CARDS * 8);
  matrices.fill(0);
  const cards = readLiveCardElements(stackRootEl);
  const coverOpenEl = readCoverOpen(stackRootEl);
  const signature = buildLiveSignature(cards, coverRepulsionEl, coverOpenEl);
  if (!stackRootEl) {
    return { count: 0, matrices, signature };
  }
  const coverRep = parseCssTransform2D(coverRepulsionEl?.style.transform ?? "");
  const openScaleX = Math.max(
    0.5,
    parseCssTransform2D(coverOpenEl?.style.transform ?? "")[0]
  );
  let count = 0;

  for (let k = 0; k < MAX_LIVE_CARDS; k += 1) {
    const cardEl = cards[k] ?? null;
    if (!cardEl) {
      continue;
    }
    const parentEl = cardEl.parentElement;
    const opacity = readInlineOpacity(cardEl) * readInlineOpacity(parentEl);
    if (opacity <= 0.001) {
      continue;
    }
    const [cardW, cardH] = parseCardBoxSize(cardEl.dataset.folderCardSize);
    const cardRep = parseCssTransform2D(parentEl?.style.transform ?? "");
    const cardM = parseCssTransform2D(cardEl.style.transform);

    // Combine card transform with relative repulsion offset into cover local px.
    const tx = (cardM[4] + (cardRep[4] - coverRep[4])) / openScaleX;
    const ty = cardM[5] + (cardRep[5] - coverRep[5]);
    const A = (cardM[0] * cardW) / openScaleX;
    const B = cardM[1] * cardW;
    const C = (cardM[2] * cardH) / openScaleX;
    const D = cardM[3] * cardH;
    const det = A * D - B * C;
    if (Math.abs(det) < 1e-6) {
      continue;
    }
    const invDet = 1 / det;
    const base = k * 8;
    matrices[base] = D * invDet;
    matrices[base + 1] = -C * invDet;
    matrices[base + 2] = (C * ty - D * tx) * invDet;
    matrices[base + 3] = opacity;
    matrices[base + 4] = -B * invDet;
    matrices[base + 5] = A * invDet;
    matrices[base + 6] = (B * tx - A * ty) * invDet;
    matrices[base + 7] = 1;
    count += 1;
  }

  return { count, matrices, signature };
};

// ---------------------------------------------------------------------------
// Public renderer types
// ---------------------------------------------------------------------------

export interface FolderLogoInput {
  finish: CoverLogoFinish;
  rect: { height: number; width: number; x: number; y: number };
  src: string;
}

export type FolderCardPreview =
  | {
      imageSrc: string;
      kind: "project";
      title: string;
    }
  | {
      date?: string;
      kind: "article";
      readingMinutes?: number;
      subtitle?: string;
      title: string;
    };

export interface FolderFrame {
  boardBase?: string;
  bulge: number;
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  nocturne: number;
  nocturneGlow: number;
  pixelHeight: number;
  pixelWidth: number;
  receiverZ: number;
  rig: LocalStudioRig;
  seed: { x: number; y: number };
  shadows: readonly LocalShadowProxy[];
  tint?: string;
  viewCenter: { x: number; y: number };
  width: number;
}

export interface FolderSurface {
  destroy: () => void;
  render: (frame: FolderFrame) => void;
  /** Polls live `[data-folder-card="0..2"]` inline transforms; returns true when any pose changed. */
  syncLiveCards: () => boolean;
}

// ---------------------------------------------------------------------------
// Texture loading & canonical card layer rasterization
// ---------------------------------------------------------------------------

const loadStraightRgbaTexture = async (device: GPUDevice, src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [bitmap.width, bitmap.height],
    usage: TEXTURE_USAGE,
  });
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { premultipliedAlpha: false, texture },
    [bitmap.width, bitmap.height]
  );
  bitmap.close();
  return texture;
};

const packPrtStrip = (
  source: Uint8ClampedArray,
  stripWidth: number,
  tileHeight: number
) => {
  const tileWidth = Math.max(1, Math.floor(stripWidth / PRT_TILES));
  const stride = stripWidth * 4;
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * 2);
  for (let y = 0; y < tileHeight; y += 1) {
    const rowOffset = y * stride;
    const dstRow = y * tileWidth * 4;
    for (let x = 0; x < tileWidth; x += 1) {
      const dst = dstRow + x * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        packed[dst + channel] =
          source[rowOffset + (channel * tileWidth + x) * 4] ?? 0;
        packed[layerBytes + dst + channel] =
          source[rowOffset + ((channel + 4) * tileWidth + x) * 4] ?? 0;
      }
    }
  }
  return { packed, tileWidth };
};

const loadPrtTexture = async (device: GPUDevice, src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  const strip = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
  });
  const stripWidth = strip.width;
  const tileHeight = Math.max(1, strip.height);
  const canvas = new OffscreenCanvas(stripWidth, tileHeight);
  const context = canvas.getContext("2d");
  if (!context) {
    strip.close();
    throw new Error("No 2D context for folder PRT unpacking");
  }
  context.drawImage(strip, 0, 0);
  const source = context.getImageData(0, 0, stripWidth, tileHeight).data;
  strip.close();

  const { packed, tileWidth } = packPrtStrip(source, stripWidth, tileHeight);
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, 2],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, 2]
  );
  return texture;
};

const rasterizeLogo = async (logo: FolderLogoInput) => {
  const image = new Image();
  image.src = logo.src;
  await image.decode();
  const canvas = new OffscreenCanvas(
    Math.ceil(logo.rect.width * LOGO_DENSITY),
    Math.ceil(logo.rect.height * LOGO_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder logo");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

const createBlankTexture = (device: GPUDevice) =>
  device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: TEXTURE_USAGE,
  });

const createBlankTextureArray = (device: GPUDevice, layers = MAX_LIVE_CARDS) =>
  device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, layers],
    usage: TEXTURE_USAGE,
  });

const loadOptionalBitmap = async (
  src: string | undefined
): Promise<ImageBitmap | null> => {
  if (!src) {
    return null;
  }
  try {
    const response = await fetch(src);
    if (!response.ok) {
      return null;
    }
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
};

const drawRoundedRect = (
  ctx: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

const drawImageCover = (
  ctx: OffscreenCanvasRenderingContext2D,
  img: ImageBitmap,
  x: number,
  y: number,
  w: number,
  h: number
) => {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
};

const wrapLines = (
  ctx: OffscreenCanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const words = text.trim().split(WHITESPACE_SPLIT).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const lines: string[] = [];
  let current = words[0] ?? "";
  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      if (lines.length === maxLines) {
        return lines;
      }
      current = words[i] ?? "";
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  return lines;
};

/**
 * Renders one canonical square project print (`[0..1] × [0..1]`) with a crisp
 * 5px `#eef3f8` border around rich dark-contrasted `#070f13` artwork so the
 * frosted sleeve reveals dramatic `frostfolder` silhouette contrast against
 * the translucent back cover.
 */
const drawProjectCardLayer = (
  ctx: OffscreenCanvasRenderingContext2D,
  img: ImageBitmap | null,
  sizePx: number
) => {
  const border = Math.max(4, Math.round((5 / 350) * sizePx));
  ctx.fillStyle = "#eef3f8";
  ctx.fillRect(0, 0, sizePx, sizePx);

  const innerW = sizePx - border * 2;
  const innerH = sizePx - border * 2;
  ctx.fillStyle = "#070f13";
  ctx.fillRect(border, border, innerW, innerH);

  if (img) {
    const scratch = new OffscreenCanvas(innerW, innerH);
    const sctx = scratch.getContext("2d");
    if (sctx) {
      drawImageCover(sctx, img, 0, 0, innerW, innerH);
      const imageData = sctx.getImageData(0, 0, innerW, innerH);
      const { data } = imageData;
      let lumaSum = 0;
      const count = Math.max(1, data.length / 4);
      for (let i = 0; i < data.length; i += 4) {
        lumaSum +=
          (0.2126 * (data[i] ?? 0) +
            0.7152 * (data[i + 1] ?? 0) +
            0.0722 * (data[i + 2] ?? 0)) /
          255;
      }
      const avgLuma = lumaSum / count;
      const gain = avgLuma > 0.45 ? 0.34 : 0.28;
      const gamma = avgLuma > 0.45 ? 1.55 : 1.45;
      for (let i = 0; i < data.length; i += 4) {
        const rRaw = (data[i] ?? 0) / 255;
        const gRaw = (data[i + 1] ?? 0) / 255;
        const bRaw = (data[i + 2] ?? 0) / 255;
        const pxLuma = 0.2126 * rRaw + 0.7152 * gRaw + 0.0722 * bRaw;
        // Desaturate bright illustration patches (e.g. mascot faces) into subtle
        // architectural graphite tones so no cartoon blotch ghosts through smoke.
        const r = pxLuma + (rRaw - pxLuma) * 0.22;
        const g = pxLuma + (gRaw - pxLuma) * 0.22;
        const b = pxLuma + (bRaw - pxLuma) * 0.22;
        data[i] = Math.min(255, Math.round(8 + r ** gamma * gain * 220));
        data[i + 1] = Math.min(255, Math.round(14 + g ** gamma * gain * 222));
        data[i + 2] = Math.min(255, Math.round(18 + b ** gamma * gain * 224));
      }
      sctx.putImageData(imageData, 0, 0);
      ctx.drawImage(scratch, border, border, innerW, innerH);
    }
  } else {
    // Fallback architectural plate if an image is unavailable.
    const grad = ctx.createLinearGradient(border, border, sizePx, sizePx);
    grad.addColorStop(0, "#101c22");
    grad.addColorStop(1, "#060c10");
    ctx.fillStyle = grad;
    ctx.fillRect(border, border, innerW, innerH);
  }
};

/**
 * Renders one canonical article card (`240 × 360` scaled 1.5× -> `360 × 540`)
 * with crisp `#f5f7fa` cotton paper and rich dark `#11181c` editorial header,
 * graphic figure block, and prose columns.
 */
const drawArticleCardLayer = (
  ctx: OffscreenCanvasRenderingContext2D,
  card: Extract<FolderCardPreview, { kind: "article" }>,
  width: number,
  height: number
) => {
  const scale = width / 240;
  ctx.save();
  ctx.scale(scale, scale);
  const w = 240;
  const h = height / scale;

  ctx.fillStyle = "#f5f7fa";
  ctx.fillRect(0, 0, w, h);

  const inset = 18;
  const contentW = w - inset * 2;
  let y = inset + 14;

  const metaParts = [
    card.date,
    card.readingMinutes ? `${card.readingMinutes} min read` : undefined,
  ].filter(Boolean);
  if (metaParts.length > 0) {
    ctx.fillStyle = "#48545c";
    ctx.font = "600 9px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(metaParts.join(" · ").toUpperCase(), inset, y);
    y += 20;
  } else {
    y += 8;
  }

  ctx.fillStyle = "#11181c";
  ctx.font = "700 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  for (const line of wrapLines(ctx, card.title, contentW, 3)) {
    ctx.fillText(line, inset, y);
    y += 22;
  }

  y += 4;
  ctx.fillStyle = "rgba(17, 24, 28, 0.28)";
  ctx.fillRect(inset, y, contentW * 0.72, 1.2);
  y += 14;

  if (card.subtitle) {
    ctx.fillStyle = "#263238";
    ctx.font =
      "400 10.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
    for (const line of wrapLines(ctx, card.subtitle, contentW, 3)) {
      ctx.fillText(line, inset, y);
      y += 15;
    }
    y += 8;
  }

  // Subtle warm-editorial callout box & balanced prose paragraphs (no black brick).
  const proseWidths = [
    0.95, 0.98, 0.89, 0.76, 0.94, 0.97, 0.86, 0.92, 0.81, 0.64,
  ];
  ctx.fillStyle = "rgba(28, 24, 20, 0.28)";
  for (const [lineIndex, ratio] of proseWidths.entries()) {
    if (y > h - inset - 6) {
      break;
    }
    drawRoundedRect(ctx, inset, y, contentW * ratio, 3.6, 1.2);
    ctx.fill();
    y += lineIndex === 3 ? 17 : 10.5;
  }
  ctx.restore();
};

/**
 * Rasterizes up to 3 cards into a 3-layer canonical `innerCards` bitmap array
 * (`420 × 420` per layer for projects, `360 × 540` per layer for articles).
 */
const rasterizeInnerCardLayers = async (
  previews: readonly FolderCardPreview[]
): Promise<ImageBitmap[] | null> => {
  const sliced = previews.slice(0, MAX_LIVE_CARDS);
  if (sliced.length === 0) {
    return null;
  }
  const isArticle = sliced[0]?.kind === "article";
  const layerW = isArticle ? ARTICLE_CARD_LAYER_W : PROJECT_CARD_LAYER_PX;
  const layerH = isArticle ? ARTICLE_CARD_LAYER_H : PROJECT_CARD_LAYER_PX;

  const projectBitmaps = isArticle
    ? []
    : await Promise.all(
        sliced.map((card) =>
          card.kind === "project"
            ? loadOptionalBitmap(card.imageSrc)
            : Promise.resolve(null)
        )
      );

  const bitmapPromises: Promise<ImageBitmap>[] = [];
  for (let k = 0; k < MAX_LIVE_CARDS; k += 1) {
    const canvas = new OffscreenCanvas(layerW, layerH);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No 2D context for folder inner card layer");
    }
    const preview = sliced[k];
    if (preview) {
      if (preview.kind === "article") {
        drawArticleCardLayer(ctx, preview, layerW, layerH);
      } else {
        const img = projectBitmaps[k] ?? null;
        drawProjectCardLayer(ctx, img, layerW);
        img?.close();
      }
    }
    bitmapPromises.push(
      createImageBitmap(canvas, {
        colorSpaceConversion: "none",
        premultiplyAlpha: "premultiply",
      })
    );
  }
  return Promise.all(bitmapPromises);
};

// ---------------------------------------------------------------------------
// Shared GPUDevice resources (compiled pipelines + Cycles maps)
// ---------------------------------------------------------------------------

const createPassPipeline = (
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string
) =>
  device.createRenderPipelineAsync({
    fragment: {
      entryPoint,
      module,
      targets: [{ format: "rgba8unorm" }],
    },
    layout: "auto",
    primitive: { topology: "triangle-strip" },
    vertex: { entryPoint: "vsPass", module },
  });

const getSharedResources = cachePerDevice(async (gpu) => {
  const [module, frostMaps, frostPrt, frostLightmap, folioMaps] =
    await Promise.all([
      compileShader(gpu.device, buildLitShaderCode(shaderSource)),
      loadStraightRgbaTexture(gpu.device, frostMapsUrl),
      loadPrtTexture(gpu.device, frostPrtUrl),
      loadStraightRgbaTexture(gpu.device, frostLightmapUrl),
      loadStraightRgbaTexture(gpu.device, folioMapsUrl),
    ]);
  const [
    pipeline,
    bakePipeline,
    compositeInnerPipeline,
    blurHPipeline,
    blurVPipeline,
  ] = await Promise.all([
    createQuadPipeline(gpu, module),
    createPassPipeline(gpu.device, module, "fsBake"),
    createPassPipeline(gpu.device, module, "fsCompositeInner"),
    createPassPipeline(gpu.device, module, "fsBlurH"),
    createPassPipeline(gpu.device, module, "fsBlurV"),
  ]);
  return {
    bakePipeline,
    blurHPipeline,
    blurVPipeline,
    compositeInnerPipeline,
    folioMaps,
    frostLightmap,
    frostMaps,
    frostPrt,
    pipeline,
    sampler: gpu.device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    }),
  };
});

// Safari keeps a 2D context's `filter` and reads it back, but draws through
// it unblurred, so a probe checks that a blur actually spreads.
let filterBlurs: boolean | undefined;
const canFilterBlur = () => {
  if (filterBlurs === undefined) {
    const context = new OffscreenCanvas(16, 16).getContext("2d");
    if (context) {
      context.filter = "blur(2px)";
      context.fillRect(8, 0, 8, 16);
      filterBlurs = (context.getImageData(5, 8, 1, 1).data[3] ?? 0) > 0;
    } else {
      filterBlurs = false;
    }
  }
  return filterBlurs;
};

const drawBlurred = (
  context: OffscreenCanvasRenderingContext2D,
  sigma: number,
  color: string,
  draw: () => void
) => {
  context.save();
  if (sigma > 0 && canFilterBlur()) {
    context.filter = `blur(${sigma}px)`;
  } else if (sigma > 0) {
    const away = context.canvas.width + sigma * 8;
    context.setTransform(
      new DOMMatrix()
        .translateSelf(-away, 0)
        .multiplySelf(context.getTransform())
    );
    context.shadowColor = color;
    context.shadowBlur = sigma * 2;
    context.shadowOffsetX = away;
  }
  draw();
  context.restore();
};

const rasterizeOutline = (size: { height: number; width: number }) => {
  const canvas = new OffscreenCanvas(
    Math.ceil((size.width + SHAPE_MARGIN * 2) * SHAPE_DENSITY),
    Math.ceil((size.height + SHAPE_MARGIN * 2) * SHAPE_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder outline");
  }
  context.scale(SHAPE_DENSITY, SHAPE_DENSITY);
  context.translate(SHAPE_MARGIN, SHAPE_MARGIN);
  context.scale(
    size.width / FOLDER_SHAPE_SIZE.width,
    size.height / FOLDER_SHAPE_SIZE.height
  );
  const outline = new Path2D(FOLDER_SHAPE_PATH);
  context.globalCompositeOperation = "lighter";
  for (const [color, blur] of [
    ["#f00", 0],
    ["#0f0", BEVEL_BLUR],
    ["#00f", BULGE_BLUR],
  ] as const) {
    context.fillStyle = color;
    drawBlurred(context, blur * SHAPE_DENSITY, color, () =>
      context.fill(outline)
    );
  }
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

const rasterizeGlows = (
  size: { height: number; width: number },
  glows: readonly BoardGlow[]
) => {
  const canvas = new OffscreenCanvas(
    Math.ceil(size.width * GLOW_DENSITY),
    Math.ceil(size.height * GLOW_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder glows");
  }
  for (const { at, color, size: radius } of [...glows].reverse()) {
    context.setTransform(
      radius.x * canvas.width,
      0,
      0,
      radius.y * canvas.height,
      at.x * canvas.width,
      at.y * canvas.height
    );
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, `${color}00`);
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
  }
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

const rasterizeSeam = (size: { height: number; width: number }) => {
  const canvas = new OffscreenCanvas(
    Math.ceil((size.width + SHAPE_MARGIN * 2) * SEAM_DENSITY),
    Math.ceil((size.height + SHAPE_MARGIN * 2) * SEAM_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder seam");
  }
  context.scale(SEAM_DENSITY, SEAM_DENSITY);
  context.translate(SHAPE_MARGIN, SHAPE_MARGIN);
  context.scale(
    size.width / FOLDER_SHAPE_SIZE.width,
    size.height / FOLDER_SHAPE_SIZE.height
  );
  const unit = FOLDER_SHAPE_SIZE.width / size.width;
  const outline = new Path2D(FOLDER_SHAPE_PATH);
  context.clip(outline);
  const band = (color: string, width: number, dash: number[], blur: number) => {
    const layer = new OffscreenCanvas(canvas.width, canvas.height);
    const layerContext = layer.getContext("2d");
    if (!layerContext) {
      throw new Error("No 2D context for the folder seam");
    }
    layerContext.setTransform(context.getTransform());
    layerContext.setLineDash(dash.map((length) => length * unit));
    layerContext.lineCap = "round";
    layerContext.lineJoin = "round";
    layerContext.strokeStyle = color;
    layerContext.lineWidth = width * unit;
    drawRoundedRect(
      layerContext,
      SEAM.x,
      SEAM.y,
      SEAM.width,
      SEAM.height,
      SEAM.radius
    );
    layerContext.stroke();
    context.save();
    context.resetTransform();
    context.globalCompositeOperation = "lighter";
    drawBlurred(context, blur * SEAM_DENSITY, color, () =>
      context.drawImage(layer, 0, 0)
    );
    context.restore();
  };
  band("#0f0", SEAM.groove, [], 0.7);
  band("#f00", SEAM.thread, [SEAM.dash, SEAM.gap], 0.3);
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

export interface AttachFolderOptions {
  canvas: HTMLCanvasElement;
  cardPreviews: readonly FolderCardPreview[];
  coverRepulsionEl: HTMLElement | null;
  glows: readonly BoardGlow[];
  logo: FolderLogoInput | null;
  material: FolderMaterial;
  optics: FolderOptics | null;
  pattern?: "grid";
  signal: AbortSignal;
  size: { height: number; width: number };
  stackRootEl: HTMLElement | null;
}

/**
 * Prepares the 4-pass separable-Gaussian optical pocket compositor over one
 * folder cover (strictly `240 × 340`; only the final pass overhangs it by
 * `FOLDER_CANVAS_MARGIN`).
 */
export const attachFolder = async ({
  canvas,
  cardPreviews,
  coverRepulsionEl,
  glows,
  logo,
  material,
  optics,
  pattern,
  signal,
  size,
  stackRootEl,
}: AttachFolderOptions): Promise<FolderSurface> => {
  const look = MATERIALS[material];
  const logoFinish = logo ? LOGO_FINISHES[logo.finish] : null;
  const isTransmissive = optics !== null;
  const isArticleStack = cardPreviews[0]?.kind === "article";
  const hasGridPattern = pattern === "grid";
  const opticTint = hexToSrgb(optics?.tint);
  const lmMat = computeLightmapColorMatrix(optics?.tint);
  const maxSlope = Math.max(
    0.25,
    SURFACE_MAX_SLOPE[material] + Math.abs(logoFinish?.relief ?? 0) * 1.1
  );

  const [
    shared,
    outlineBitmap,
    logoBitmap,
    seamBitmap,
    glowBitmap,
    cardBitmaps,
  ] = await Promise.all([
    getSharedResources(),
    rasterizeOutline(size),
    logo ? rasterizeLogo(logo) : Promise.resolve(null),
    material === "leather" ? rasterizeSeam(size) : Promise.resolve(null),
    glows.length > 0 ? rasterizeGlows(size, glows) : Promise.resolve(null),
    isTransmissive
      ? rasterizeInnerCardLayers(cardPreviews)
      : Promise.resolve(null),
  ]);

  const {
    gpu,
    value: {
      bakePipeline,
      blurHPipeline,
      blurVPipeline,
      compositeInnerPipeline,
      folioMaps,
      frostLightmap,
      frostMaps,
      frostPrt,
      pipeline,
      sampler,
    },
  } = shared;

  if (signal.aborted) {
    outlineBitmap.close();
    logoBitmap?.close();
    seamBitmap?.close();
    glowBitmap?.close();
    if (cardBitmaps) {
      for (const bmp of cardBitmaps) {
        bmp.close();
      }
    }
    signal.throwIfAborted();
  }

  const [outline, logoTexture, seam, glowTexture, innerCardsTexture] =
    await Promise.all([
      createMipmappedTexture(gpu.device, outlineBitmap),
      logoBitmap
        ? createMipmappedTexture(gpu.device, logoBitmap)
        : Promise.resolve(createBlankTexture(gpu.device)),
      seamBitmap
        ? createMipmappedTexture(gpu.device, seamBitmap)
        : Promise.resolve(createBlankTexture(gpu.device)),
      glowBitmap
        ? createMipmappedTexture(gpu.device, glowBitmap)
        : Promise.resolve(createBlankTexture(gpu.device)),
      cardBitmaps
        ? createMipmappedTextureArray(gpu.device, cardBitmaps)
        : Promise.resolve(createBlankTextureArray(gpu.device, MAX_LIVE_CARDS)),
    ]);

  if (signal.aborted) {
    outline.destroy();
    logoTexture.destroy();
    seam.destroy();
    glowTexture.destroy();
    innerCardsTexture.destroy();
    signal.throwIfAborted();
  }

  const rawW = Math.max(1, Math.round(size.width * BAKE_DENSITY));
  const rawH = Math.max(1, Math.round(size.height * BAKE_DENSITY));
  const blurW = Math.max(1, Math.round(size.width));
  const blurH = Math.max(1, Math.round(size.height));

  const bakedTexture = gpu.device.createTexture({
    format: "rgba8unorm",
    size: [rawW, rawH],
    usage: RENDER_TARGET_USAGE,
  });
  const innerRawTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [rawW, rawH],
        usage: RENDER_TARGET_USAGE,
      })
    : createBlankTexture(gpu.device);
  const innerTempTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [blurW, blurH],
        usage: RENDER_TARGET_USAGE,
      })
    : null;
  const innerBlurTex = isTransmissive
    ? gpu.device.createTexture({
        format: "rgba8unorm",
        size: [blurW, blurH],
        usage: RENDER_TARGET_USAGE,
      })
    : createBlankTexture(gpu.device);

  const bakedView = bakedTexture.createView();
  const innerRawView = innerRawTex.createView();
  const innerTempView = innerTempTex?.createView() ?? null;
  const innerBlurView = innerBlurTex.createView();

  const buffer = gpu.device.createBuffer({
    size: FOLDER_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });

  const bakeBindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 2, resource: sampler },
      { binding: 3, resource: logoTexture.createView() },
      { binding: 4, resource: seam.createView() },
    ],
    layout: bakePipeline.getBindGroupLayout(0),
  });

  const compositeInnerBindGroup = isTransmissive
    ? gpu.device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer } },
          { binding: 2, resource: sampler },
          {
            binding: 9,
            resource: innerCardsTexture.createView({ dimension: "2d-array" }),
          },
        ],
        layout: compositeInnerPipeline.getBindGroupLayout(0),
      })
    : null;

  // The blur passes read the pocket's air gap to set their radius.
  const frostMapsView = frostMaps.createView();
  const blurHBindGroup = isTransmissive
    ? gpu.device.createBindGroup({
        entries: [
          { binding: 0, resource: { buffer } },
          { binding: 2, resource: sampler },
          { binding: 7, resource: frostMapsView },
          { binding: 10, resource: innerRawView },
        ],
        layout: blurHPipeline.getBindGroupLayout(0),
      })
    : null;

  const blurVBindGroup =
    isTransmissive && innerTempView
      ? gpu.device.createBindGroup({
          entries: [
            { binding: 0, resource: { buffer } },
            { binding: 2, resource: sampler },
            { binding: 7, resource: frostMapsView },
            { binding: 10, resource: innerTempView },
          ],
          layout: blurVPipeline.getBindGroupLayout(0),
        })
      : null;

  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: outline.createView() },
      { binding: 2, resource: sampler },
      { binding: 3, resource: logoTexture.createView() },
      { binding: 5, resource: glowTexture.createView() },
      { binding: 6, resource: bakedView },
      {
        binding: 7,
        resource: (isTransmissive ? frostMaps : folioMaps).createView(),
      },
      {
        binding: 8,
        resource: frostPrt.createView({ dimension: "2d-array" }),
      },
      { binding: 11, resource: frostLightmap.createView() },
      { binding: 13, resource: innerBlurView },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(FOLDER_FLOATS);
  const liveMatrices = new Float32Array(MAX_LIVE_CARDS * 8);
  let liveCount = 0;
  let lastCardSignature = "";

  const syncLiveCards = (): boolean => {
    if (!isTransmissive) {
      return false;
    }
    const cards = readLiveCardElements(stackRootEl);
    const sig = buildLiveSignature(
      cards,
      coverRepulsionEl,
      readCoverOpen(stackRootEl)
    );
    if (sig === lastCardSignature) {
      return false;
    }
    const result = readLiveCardInverseMatrices(
      stackRootEl,
      coverRepulsionEl,
      size,
      liveMatrices
    );
    liveCount = result.count;
    lastCardSignature = result.signature;
    return true;
  };

  // Seed initial live matrices immediately at attach time.
  if (isTransmissive) {
    const initial = readLiveCardInverseMatrices(
      stackRootEl,
      coverRepulsionEl,
      size,
      liveMatrices
    );
    liveCount = initial.count;
    lastCardSignature = initial.signature;
  }

  let baked = false;
  let bakedHeight = Number.NaN;
  let bakedSeedX = Number.NaN;
  let bakedSeedY = Number.NaN;
  let bakedWidth = Number.NaN;

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      bakedTexture.destroy();
      outline.destroy();
      logoTexture.destroy();
      seam.destroy();
      glowTexture.destroy();
      innerCardsTexture.destroy();
      innerRawTex.destroy();
      innerTempTex?.destroy();
      innerBlurTex.destroy();
    },
    render: (frame) => {
      // Ensure live card matrices reflect any DOM update right before GPU upload.
      syncLiveCards();
      const tint = hexToTintRgb(frame.tint);
      const boardBaseRgb = hexToSrgb(frame.boardBase);
      data.set([
        // 0..3: sizeAndMode
        frame.width,
        frame.height,
        frame.intensity,
        look.surface,
        // 4..7: light
        frame.rig.pointLamp.x,
        frame.rig.pointLamp.y,
        frame.rig.pointLamp.z,
        SHAPE_MARGIN,
        // 8..11: seedBulgeNocturne
        frame.seed.x,
        frame.seed.y,
        frame.bulge,
        frame.nocturne,
        // 12..15: logoRect
        logo?.rect.x ?? 0,
        logo?.rect.y ?? 0,
        logo?.rect.width ?? 0,
        logo?.rect.height ?? 0,
        // 16..19: logoFinish
        logoFinish?.relief ?? 0,
        logoFinish?.gloss ?? 0,
        logoFinish?.shininess ?? 1,
        logoFinish?.tint ?? 0,
        // 20..23: tint
        tint[0],
        tint[1],
        tint[2],
        look.tint ?? 0,
        // 24..27: lobes
        look.broad[0],
        look.broad[1],
        look.sharp[0],
        look.sharp[1],
        // 28..31: shading
        look.shade[0],
        look.shade[1],
        look.rim.height,
        look.rim.strength,
        // 32..35: effects
        look.rim.back ?? 0,
        look.sparkle ?? 0,
        maxSlope,
        frame.receiverZ,
        // 36..39: response
        glows.length > 0 ? GLOW_RESPONSE : 0,
        logoFinish?.glow ?? 0,
        logoFinish?.metal ?? 0,
        logoFinish?.lightness ?? 0,
        // 40..43: optics
        isTransmissive ? 1 : 0,
        optics?.density ?? 0,
        optics?.maxFrostPx ?? 0,
        optics?.pipeGlow ?? 0,
        // 44..47: opticTint
        opticTint[0],
        opticTint[1],
        opticTint[2],
        frame.nocturneGlow,
        // 48..51: viewAndPattern
        frame.viewCenter.x,
        frame.viewCenter.y,
        hasGridPattern ? 1 : 0,
        isArticleStack ? 1 : 0,
        // 52..55: boardBase
        boardBaseRgb[0],
        boardBaseRgb[1],
        boardBaseRgb[2],
        liveCount,
        // 56..67: lightmapColorMatrix rows
        lmMat[0],
        lmMat[1],
        lmMat[2],
        0,
        lmMat[3],
        lmMat[4],
        lmMat[5],
        0,
        lmMat[6],
        lmMat[7],
        lmMat[8],
        0,
      ]);
      data.set(liveMatrices, FOLDER_CARD_INV_OFFSET);
      data.set(
        [readCoverOpenAngle(readCoverOpen(stackRootEl)), 0, 0, 0],
        FOLDER_HINGE_OFFSET
      );
      packStudioRig(frame.rig, data, FOLDER_RIG_OFFSET);
      packReceiverProxies(frame.shadows, data, FOLDER_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);

      if (
        canvas.width !== frame.pixelWidth ||
        canvas.height !== frame.pixelHeight
      ) {
        canvas.width = frame.pixelWidth;
        canvas.height = frame.pixelHeight;
      }

      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

      if (
        !baked ||
        bakedSeedX !== frame.seed.x ||
        bakedSeedY !== frame.seed.y ||
        bakedWidth !== frame.width ||
        bakedHeight !== frame.height
      ) {
        const bakePass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0, b: 0, g: 127 / 255, r: 127 / 255 },
              loadOp: "clear",
              storeOp: "store",
              view: bakedView,
            },
          ],
        });
        bakePass.setPipeline(bakePipeline);
        bakePass.setBindGroup(0, bakeBindGroup);
        bakePass.draw(4);
        bakePass.end();
        baked = true;
        bakedSeedX = frame.seed.x;
        bakedSeedY = frame.seed.y;
        bakedWidth = frame.width;
        bakedHeight = frame.height;
      }

      if (
        isTransmissive &&
        compositeInnerBindGroup &&
        blurHBindGroup &&
        blurVBindGroup &&
        innerTempView
      ) {
        const pass1 = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 1, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: innerRawView,
            },
          ],
        });
        pass1.setPipeline(compositeInnerPipeline);
        pass1.setBindGroup(0, compositeInnerBindGroup);
        pass1.draw(4);
        pass1.end();

        const pass2 = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 1, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: innerTempView,
            },
          ],
        });
        pass2.setPipeline(blurHPipeline);
        pass2.setBindGroup(0, blurHBindGroup);
        pass2.draw(4);
        pass2.end();

        const pass3 = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 1, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: innerBlurView,
            },
          ],
        });
        pass3.setPipeline(blurVPipeline);
        pass3.setBindGroup(0, blurVBindGroup);
        pass3.draw(4);
        pass3.end();
      }

      const mainPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            clearValue: { a: 0, b: 0, g: 0, r: 0 },
            loadOp: "clear",
            storeOp: "store",
            view: context.getCurrentTexture().createView(),
          },
        ],
      });
      mainPass.setPipeline(pipeline);
      mainPass.setBindGroup(0, bindGroup);
      mainPass.draw(4);
      mainPass.end();

      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
    syncLiveCards,
  };
};
