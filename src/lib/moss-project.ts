/** Lifecycle status for a project displayed in Moss World. */
export type MossProjectStatus = "Active" | "Maintaining" | "Archived";

/** Optional platform classification for an outbound project link. */
export type MossProjectLinkType = "Figma" | "GitHub" | "Web";

/** Normalized linear-style RGB accent color in [0, 1] used for screen/ambient glow. */
export type MossGlowColor = readonly [r: number, g: number, b: number];

export interface MossProjectLink {
  count?: string;
  label: string;
  type?: MossProjectLinkType;
  url: string;
}

export interface MossImageSlide {
  kind: "image";
  label: string;
  src: string;
}

export interface MossVideoSlide {
  kind: "video";
  label: string;
  poster?: string;
  src: string;
}

export type MossProjectSlide = MossImageSlide | MossVideoSlide;

export interface MossProject {
  glowColor: MossGlowColor;
  icon: string;
  id: string;
  primaryLink: MossProjectLink;
  secondaryLink?: MossProjectLink;
  slides: readonly MossProjectSlide[];
  stats?: string;
  status: MossProjectStatus;
  summary: string;
  title: string;
}

/** Total number of fun-project stations in Moss World (matching the 9 keycaps). */
export const MOSS_STATION_COUNT = 9;

const normalizeCount = (count: number): number =>
  Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;

/** Clamps a station index into `[0, count - 1]`. Returns `0` when `count <= 0` or input is non-finite. */
export const clampStationIndex = (index: number, count: number): number => {
  const safeCount = normalizeCount(count);
  if (safeCount === 0 || !Number.isFinite(index)) {
    return 0;
  }
  const integer = Math.trunc(index);
  return Math.min(safeCount - 1, Math.max(0, integer));
};

/** Wraps any finite station index (including negative indices) cleanly into `[0, count - 1]`. */
export const wrapStationIndex = (index: number, count: number): number => {
  const safeCount = normalizeCount(count);
  if (safeCount === 0 || !Number.isFinite(index)) {
    return 0;
  }
  const integer = Math.trunc(index);
  return ((integer % safeCount) + safeCount) % safeCount;
};

/** Moves from `current` by `delta`, either wrapping around ends (default) or clamping. */
export const stepStationIndex = (
  current: number,
  delta: number,
  count: number,
  wrap = true
): number => {
  const safeCount = normalizeCount(count);
  if (safeCount === 0) {
    return 0;
  }
  const base = Number.isFinite(current) ? Math.trunc(current) : 0;
  const offset = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const next = base + offset;
  return wrap
    ? wrapStationIndex(next, safeCount)
    : clampStationIndex(next, safeCount);
};

/** Clamps a slide index into `[0, slideCount - 1]`. */
export const clampSlideIndex = (index: number, slideCount: number): number =>
  clampStationIndex(index, slideCount);

/** Wraps a slide index into `[0, slideCount - 1]`. */
export const wrapSlideIndex = (index: number, slideCount: number): number =>
  wrapStationIndex(index, slideCount);

/** Finds a project's station index by its stable slug `id`, or `-1` if absent. */
export const findProjectIndexById = (
  projects: readonly MossProject[],
  id: string
): number => projects.findIndex((project) => project.id === id);

/** Finds a project's station index by exact `title` (used when jumping from a keycap), or `-1`. */
export const findProjectIndexByTitle = (
  projects: readonly MossProject[],
  title: string
): number => projects.findIndex((project) => project.title === title);

const clampUnit = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Formats a normalized `[r, g, b]` glow tuple as a CSS `rgb(...)` color string. */
export const formatGlowRgbCss = (
  glow: MossGlowColor,
  alpha?: number
): string => {
  const r = Math.round(clampUnit(glow[0]) * 255);
  const g = Math.round(clampUnit(glow[1]) * 255);
  const b = Math.round(clampUnit(glow[2]) * 255);
  if (alpha === undefined) {
    return `rgb(${r} ${g} ${b})`;
  }
  const safeAlpha = clampUnit(alpha);
  return `rgb(${r} ${g} ${b} / ${safeAlpha})`;
};
