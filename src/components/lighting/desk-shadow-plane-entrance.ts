import type { DeskProxy } from "./desk-proxies";

export const MAX_CASTERS = 64;

export const HEADER_FLOATS = 24;

export const CASTER_FLOATS = 16;

export const TOTAL_FLOATS = HEADER_FLOATS + MAX_CASTERS * CASTER_FLOATS;

/** 0.5 backing px per CSS px: soft shadows need no full-Retina resolution. */
export const PLANE_SCALE = 0.5;

export const MAX_PLANE_DIM = 2048;

export const FADE_IN_MS = 700;

/** Matches `canvas-item-rise` (820ms) and `canvas-item-fade` (360ms) in index.css. */
export const ENTRANCE_RISE_MS = 820;

export const ENTRANCE_RISE_OFFSET_PX = 28;

export const ENTRANCE_RISE_SCALE_DELTA = 0.06;

/**
 * DeskShadowPlane fills the entire footprint behind each card; delaying its
 * shadow until the card's opacity fade (~95% opaque at 220ms) keeps solid
 * shadows from bleeding through translucent rising papers, then deepens them
 * smoothly as the card settles onto the desk.
 */
export const ENTRANCE_SHADOW_DELAY_MS = 220;

export const ENTRANCE_SHADOW_FADE_MS = 380;

export const ENTRANCE_REDUCED_DELAY_MS = 140;

export const ENTRANCE_REDUCED_FADE_MS = 260;

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Exact solver for CSS `cubic-bezier(0.16, 1, 0.3, 1)` used by `canvas-item-rise`. */
export const easeOutRise = (t: number) => {
  if (t <= 0) {
    return 0;
  }
  if (t >= 1) {
    return 1;
  }
  let u = t ** 0.4;
  for (let i = 0; i < 4; i += 1) {
    const inv = 1 - u;
    const x = 3 * inv * inv * u * 0.16 + 3 * inv * u * u * 0.3 + u * u * u;
    const dx =
      3 * inv * inv * 0.16 + 6 * inv * u * (0.3 - 0.16) + 3 * u * u * 0.7;
    u = Math.min(1, Math.max(0, u - (x - t) / dx));
  }
  return 1 - (1 - u) ** 3;
};

export interface EntranceMeta {
  delayMs: number;
  hasOrigin: boolean;
  originX: number;
  originY: number;
  tiltRad: number;
}

export const WHITESPACE_RE = /\s+/u;

export const DEFAULT_ENTRANCE_META: EntranceMeta = {
  delayMs: 0,
  hasOrigin: false,
  originX: 0,
  originY: 0,
  tiltRad: 0,
};

export const readEntranceMeta = (
  itemRoot: Element | null,
  cache: WeakMap<Element, EntranceMeta>
): EntranceMeta => {
  if (!itemRoot) {
    return DEFAULT_ENTRANCE_META;
  }
  const cached = cache.get(itemRoot);
  if (cached !== undefined) {
    return cached;
  }
  let meta = DEFAULT_ENTRANCE_META;
  if (itemRoot instanceof HTMLElement) {
    const delayMs =
      Number.parseFloat(itemRoot.style.getPropertyValue("--entrance-delay")) ||
      0;
    const tiltDeg =
      Number.parseFloat(itemRoot.style.getPropertyValue("--entrance-tilt")) ||
      0;
    const parts = itemRoot.style.transformOrigin.trim().split(WHITESPACE_RE);
    const ox = Number.parseFloat(parts[0] ?? "");
    const oy = Number.parseFloat(parts[1] ?? "");
    const hasOrigin = Number.isFinite(ox) && Number.isFinite(oy);
    meta = {
      delayMs,
      hasOrigin,
      originX: hasOrigin ? ox : 0,
      originY: hasOrigin ? oy : 0,
      tiltRad: (tiltDeg * Math.PI) / 180,
    };
  }
  cache.set(itemRoot, meta);
  return meta;
};

export const readEntranceState = ({
  cameraScale,
  entranceStartedAt,
  held,
  metaCache,
  now,
  proxy,
  reducedMotion,
}: {
  cameraScale: number;
  entranceStartedAt: number | null;
  held: boolean;
  metaCache: WeakMap<Element, EntranceMeta>;
  now: number;
  proxy: DeskProxy;
  reducedMotion: boolean;
}) => {
  let active = false;
  let fadeAlpha = 1;
  let riseLift = 0;
  let riseRemaining = 0;
  let meta = DEFAULT_ENTRANCE_META;
  if (entranceStartedAt !== null) {
    meta = readEntranceMeta(proxy.itemRoot, metaCache);
    const delay = reducedMotion ? 0 : meta.delayMs;
    const age = Math.max(0, now - entranceStartedAt - delay);
    const shadowDelay = reducedMotion
      ? ENTRANCE_REDUCED_DELAY_MS
      : ENTRANCE_SHADOW_DELAY_MS;
    const shadowFade = reducedMotion
      ? ENTRANCE_REDUCED_FADE_MS
      : ENTRANCE_SHADOW_FADE_MS;
    fadeAlpha = smoothstep((age - shadowDelay) / shadowFade);
    if (!reducedMotion && held && age < ENTRANCE_RISE_MS) {
      riseRemaining = 1 - easeOutRise(age / ENTRANCE_RISE_MS);
      riseLift = riseRemaining * 14 * cameraScale;
    }
    if (fadeAlpha < 1 || riseRemaining > 1e-4) {
      active = true;
    }
  }

  return { active, fadeAlpha, meta, riseLift, riseRemaining };
};
