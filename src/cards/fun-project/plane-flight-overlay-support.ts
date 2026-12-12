import type { LocalShadowProxy } from "@/components/lighting/desk-proxies";
import {
  type PaperPlaneVariant,
  PLANE_REST_ROTATE_DEG,
} from "@/lib/origami-plane";
import type { ScreenPoint } from "@/lib/plane-flight";

export const MAX_FLIGHT_DPR = 2;
export const RAD_TO_DEG = 180 / Math.PI;
const REST_YAW_RAD = (PLANE_REST_ROTATE_DEG * Math.PI) / 180;
export const REST_COS = Math.cos(REST_YAW_RAD);
export const REST_SIN = Math.sin(REST_YAW_RAD);
export const IDENTITY_LINEAR = { a: 1, b: 0, c: 0, d: 1 } as const;
export const NO_SHADOWS: readonly LocalShadowProxy[] = [];

export const DOM_FALLBACK_SHAPES: Record<
  PaperPlaneVariant,
  {
    lowerBase: string;
    lowerTop: string;
    silhouette: string;
    upperBase: string;
    upperTop: string;
  }
> = {
  arrowhead: {
    lowerBase: "322,116 115,117.5 94,191 142,209.5",
    lowerTop: "322,116 232,117.5 212,164",
    silhouette: "322,116 142,22.5 94,41 115,116 94,191 142,209.5",
    upperBase: "322,116 142,22.5 94,41 115,114.5",
    upperTop: "322,116 212,68 232,114.5",
  },
  "basic-dart": {
    lowerBase: "410,116 18,118.3 6,190 35,195",
    lowerTop: "410,116 145,117.5 35,195",
    silhouette: "410,116 35,37 6,42 18,116 6,190 35,195",
    upperBase: "410,116 35,37 6,42 18,113.7",
    upperTop: "410,116 35,37 145,114.5",
  },
};

export const clamp01 = (value: number): number =>
  Math.min(1, Math.max(0, value));
export const smoothstep01 = (value: number): number => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

export const measureElementCenter = (
  el: HTMLElement | null,
  fallback: ScreenPoint
): ScreenPoint => {
  if (!el) {
    return fallback;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return fallback;
  }
  return {
    x: rect.left + rect.width * 0.5,
    y: rect.top + rect.height * 0.5,
  };
};
