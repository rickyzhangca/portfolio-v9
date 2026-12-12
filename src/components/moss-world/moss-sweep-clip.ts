import { CLIP_SEGMENTS } from "./moss-sweep-shared";
import type { Front } from "@/components/liquid-glass/glass-wave-model";
import type { MossWaveMaskMode } from "./moss-sweep-types";

/**
 * Computes a CSS `clip-path` matching `fieldAt(p)`'s exact wavering `o.d = 0`
 * contour (`r(a) = radius - swell * bend(a)`) in viewport CSS pixels.
 * That contour sits right down the middle of the opaque refractive wave crest,
 * so both ahead of and behind the crest the browser renders 100% live content.
 */
export const buildWaveClipPath = (
  front: Front,
  k: number,
  vw: number,
  vh: number,
  mode: MossWaveMaskMode
): string => {
  if (!front.launched) {
    return mode === "inside" ? "circle(0px at 0px 0px)" : "";
  }
  if (front.hasCleared) {
    return mode === "inside" ? "" : "circle(0px at 0px 0px)";
  }

  const cx = front.ox * k;
  const cy = front.oy * k;

  if (mode === "inside") {
    const pts: string[] = [];
    for (let i = 0; i < CLIP_SEGMENTS; i += 1) {
      const a = (i / CLIP_SEGMENTS) * Math.PI * 2;
      const bend =
        0.62 * Math.sin(2 * a + front.time * 1.1) +
        0.38 * Math.sin(3 * a - front.time * 1.5 + 1.7);
      const r = Math.max(0, (front.radius - front.swell * bend) * k);
      const x = (cx + Math.cos(a) * r).toFixed(1);
      const y = (cy + Math.sin(a) * r).toFixed(1);
      pts.push(`${x}px ${y}px`);
    }
    return `polygon(${pts.join(",")})`;
  }

  const ringPts: string[] = [];
  for (let i = CLIP_SEGMENTS; i >= 0; i -= 1) {
    const a = ((i % CLIP_SEGMENTS) / CLIP_SEGMENTS) * Math.PI * 2;
    const bend =
      0.62 * Math.sin(2 * a + front.time * 1.1) +
      0.38 * Math.sin(3 * a - front.time * 1.5 + 1.7);
    const r = Math.max(0, (front.radius - front.swell * bend) * k);
    const x = (cx + Math.cos(a) * r).toFixed(1);
    const y = (cy + Math.sin(a) * r).toFixed(1);
    ringPts.push(`${x}px ${y}px`);
  }
  return `polygon(0px 0px, ${vw}px 0px, ${vw}px ${vh}px, 0px ${vh}px, 0px 0px, ${ringPts.join(", ")}, 0px 0px)`;
};
