import { RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import { STUDIO_RIG_FLOATS } from "./lighting-rig";

/** Header floats before StudioRig (24 × vec4f = 96 floats). */
export const FOLDER_HEADER_FLOATS = 96;
export const FOLDER_CARD_INV_OFFSET = 68;
export const FOLDER_HINGE_OFFSET = 92;
export const FOLDER_RIG_OFFSET = FOLDER_HEADER_FLOATS;
export const FOLDER_CASTERS_OFFSET = FOLDER_RIG_OFFSET + STUDIO_RIG_FLOATS;
export const FOLDER_FLOATS = FOLDER_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

/** Maximum live DOM-synchronized card layers tracked in `innerCards`. */
export const MAX_LIVE_CARDS = 3;
/** Canonical hue/saturation of `folder-frost-lightmap.webp` (Cycles V4 bake). */
export const LIGHTMAP_BASE_HUE_DEG = 188;
export const LIGHTMAP_BASE_SAT = 0.45;
/** 6 directional ring lights + 45° softbox + Cycles wide-reach studio lightmap. */
export const PRT_TILES = 8;
/** Pre-baked static surface map & Pass 1 inner-composite density per local px. */
export const BAKE_DENSITY = 2;
/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
export const RENDER_TARGET_USAGE = 0x14;
/** Logo texels per local px: crisp at the camera's closest zoom. */
export const LOGO_DENSITY = 3;
/** Canonical raster dimensions for each layer of `innerCards`. */
export const PROJECT_CARD_LAYER_PX = 420;
export const ARTICLE_CARD_LAYER_W = 360;
export const ARTICLE_CARD_LAYER_H = 540;
/** Transparent margin around the outline, so its blur fades to nothing. */
export const SHAPE_MARGIN = 64;
/** Coverage texels per local px. */
export const SHAPE_DENSITY = 2;
/** Blur radii (standard deviations) of the outline, in local px. */
export const BEVEL_BLUR = 1.5;
export const BULGE_BLUR = 18;
/** Glow texels per local px: the glows are smooth gradients. */
export const GLOW_DENSITY = 0.5;
/** How brightly the board's glows answer the lamp. */
export const GLOW_RESPONSE = 1.4;
/** Seam texels per local px: the thread is about a pixel wide. */
export const SEAM_DENSITY = 3;
export const SEAM = {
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

export const HEX_COLOR = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu;
export const WHITESPACE_SPLIT = /\s+/u;
export const TRANSFORM_FN_RE = /([a-z0-9]+)\(([^)]*)\)/giu;
export const ARG_SPLIT_RE = /[\s,]+/u;
