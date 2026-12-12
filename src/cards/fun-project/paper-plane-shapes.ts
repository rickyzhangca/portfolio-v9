import type { PaperPlaneVariant } from "@/lib/origami-plane";

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Resting nudge (card px) applied to the whole plane. Positive x is right,
// positive y is down. Tuned so the plane sits in the open space between the
// "Make designs happen" card and the right edge of the desk.
export const PLANE_NUDGE_X = 67;
export const PLANE_NUDGE_Y = 78;

// Exact plan-view fallback polygons in local (416 × 232, cy = 116) card px.
export const FALLBACK_SHAPES: Record<
  PaperPlaneVariant,
  {
    creasePath: string;
    gridAngleDeg: number;
    ink: {
      angleDeg: number;
      cx: number;
      cy: number;
      height: number;
      width: number;
    };
    keel: string;
    lowerWingBase: string;
    lowerWingTop: string;
    noseX: number;
    silhouette: string;
    tailX: number;
    upperWingBase: string;
    upperWingTop: string;
  }
> = {
  arrowhead: {
    creasePath: "M212 68 L232 114.5 L322 116 L232 117.5 L212 164",
    gridAngleDeg: 19.5,
    ink: { angleDeg: 16.5, cx: 164, cy: 77, height: 33.6, width: 96 },
    keel: "322,116 115,114.5 115,117.5",
    lowerWingBase: "322,116 115,117.5 94,191 142,209.5",
    lowerWingTop: "322,116 232,117.5 212,164",
    noseX: 322,
    silhouette: "322,116 142,22.5 94,41 115,116 94,191 142,209.5",
    tailX: 115,
    upperWingBase: "322,116 142,22.5 94,41 115,114.5",
    upperWingTop: "322,116 212,68 232,114.5",
  },
  "basic-dart": {
    creasePath: "M35 37 L145 114.5 L410 116 L145 117.5 L35 195",
    gridAngleDeg: 11.25,
    ink: { angleDeg: 16.5, cx: 164, cy: 77, height: 33.6, width: 96 },
    keel: "410,116 18,113.7 18,118.3",
    lowerWingBase: "410,116 18,118.3 6,190 35,195",
    lowerWingTop: "410,116 145,117.5 35,195",
    noseX: 410,
    silhouette: "410,116 35,37 6,42 18,116 6,190 35,195",
    tailX: 18,
    upperWingBase: "410,116 35,37 6,42 18,113.7",
    upperWingTop: "410,116 35,37 145,114.5",
  },
};
