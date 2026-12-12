import type { PaperTexture } from "./paper-renderer";

/**
 * smooth: clean writing paper (resume, about); fibre: a fibrous sheet
 * (article cards); sticky: a thin, slightly crumpled sticky note; photo: a
 * glossy print (project screenshots); label: a small paper label.
 */
export type PaperKind = "fibre" | "label" | "photo" | "smooth" | "sticky";

export interface PaperLightingProps {
  /**
   * Draws the lamp shadow of the parent's lamp shadow caster, a rounded box
   * of the paper's radius that fills the parent (a print, a sheet), on a
   * canvas behind it instead of its drop-shadow filter. Not while the paper
   * is hidden.
   */
  castsShadow?: boolean;
  /**
   * Mostly hidden, as a print tucked in a closed folder: relit only once the
   * lamp has moved well away, so it does not take turns from paper in view.
   */
  covered?: boolean;
  /** Hides the shading while the paper morphs into or out of a reader. */
  hidden?: boolean;
  kind: PaperKind;
  /** Corner radius of the paper, in its own CSS px. */
  radius: number;
}

export const MAX_CURL_LIFT = 14;
/**
 * Room past the paper's edges for the curl's shadow, in its own CSS px: the
 * shader caps its reach at 1.6x the lift, plus its softness (1 + 0.6x).
 */
export const SHADOW_MARGIN = Math.ceil(MAX_CURL_LIFT * 2.2 + 1);
/** Scales every texture layer; the layers' own heights live in the shader. */
export const RELIEF = 1;

interface PaperStock {
  /** "corner" curls one corner; "foot" lifts the bottom edge. */
  curl: "corner" | "foot";
  /** Curl height range for a 240 px sheet, in local px. */
  curlLift: readonly [number, number];
  /** Share of the sheet the curl spans. */
  curlShare: readonly [number, number];
  gloss: number;
  /** Whether to draw the multiplied shading (grain, curl and its shadow). */
  shade: boolean;
  texture: PaperTexture;
}

export const PAPER_STOCKS: Record<PaperKind, PaperStock> = {
  fibre: {
    curl: "corner",
    curlLift: [8, MAX_CURL_LIFT],
    curlShare: [0.3, 0.45],
    gloss: 0,
    shade: true,
    texture: { fibres: 1, pulp: 0.7, wrinkles: 0.25 },
  },
  label: {
    curl: "corner",
    curlLift: [8, 12],
    curlShare: [0.45, 0.6],
    gloss: 0,
    shade: true,
    texture: { fibres: 0.3, pulp: 0.9, wrinkles: 0 },
  },
  // Coated prints are stiff and smooth: what they show under a lamp is their
  // gloss, so they skip the shading pass, one canvas each instead of two. A
  // folder of 14 prints opens at once, and every canvas costs a present.
  photo: {
    curl: "corner",
    curlLift: [2, 4],
    curlShare: [0.25, 0.35],
    gloss: 1,
    shade: false,
    texture: { fibres: 0, pulp: 0, wrinkles: 0 },
  },
  smooth: {
    curl: "corner",
    curlLift: [8, MAX_CURL_LIFT],
    curlShare: [0.3, 0.45],
    gloss: 0,
    shade: true,
    texture: { fibres: 0.4, pulp: 0.8, wrinkles: 0 },
  },
  sticky: {
    curl: "foot",
    curlLift: [6, 10],
    curlShare: [0.28, 0.38],
    gloss: 0,
    shade: true,
    texture: { fibres: 0.2, pulp: 0.5, wrinkles: 0.45 },
  },
};

/**
 * A tucked writing sheet shows only its right edge past the closed cover, so
 * it waits for more lamp travel than sheets in full view, while still keeping
 * live receiver shadows from the folder cover resting on top of it (coated
 * photo prints unmount when covered, so only the two peeking article cards
 * use this).
 */
export const COVERED_PROMINENCE = 0.25;

/** Curl heights are tuned for a 240 px sheet; smaller paper curls less. */
export const CURL_REFERENCE_SIZE = 240;
export const MIN_CURL_SCALE = 0.12;

// Which corner of a sheet curls, weighted toward the lower right, where a
// right hand leaves a page.
const SHEET_CORNERS = [
  { weight: 0.45, x: 1, y: 1 },
  { weight: 0.25, x: 0, y: 1 },
  { weight: 0.2, x: 1, y: 0 },
  { weight: 0.1, x: 0, y: 0 },
];

export const pickCorner = (roll: number) => {
  let remaining = roll;
  for (const corner of SHEET_CORNERS) {
    remaining -= corner.weight;
    if (remaining <= 0) {
      return corner;
    }
  }
  return SHEET_CORNERS[0];
};

export const between = (min: number, max: number) =>
  min + Math.random() * (max - min);
