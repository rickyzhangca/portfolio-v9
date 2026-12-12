import type { KeycapFrame } from "./keycaps-renderer";

/** Marks the DOM icon each keycap stands in for; the lit caps measure it. */
export const KEYCAP_ATTRIBUTE = "data-keycap";

/**
 * Room around the caps for their shadows, in local px: a lifted cap's
 * shadow runs up to 1.6 times its height and blurs past that (3.8 times in
 * Nocturne, which outruns it: the shader fades each cap's shadow out along
 * its outline before the edge, `SHADOW_EDGE_FADE` in keycaps-shader.wgsl).
 */
export const SHADOW_MARGIN = 96;
/**
 * A cap's shape as shares of its width: its corners (the icons' artwork has
 * 80 px corners on 288 px tops), its thickness, which stands taller than the
 * pictures' walls, and the radii its top rolls over and its foot tucks under
 * with.
 */
export const CORNER_SHARE = 80 / 288;
export const THICKNESS_SHARE = 0.22;
export const ROLL_SHARE = 0.15;
export const FOOT_SHARE = 0.05;
/** How quickly a cap follows the pointer's lift, per second. */
export const LIFT_RATE = 20;

export type Rect = KeycapFrame["top"];

export interface CapLayout {
  thickness: number;
  top: Rect;
}

export const ease = (
  value: number,
  target: number,
  rate: number,
  elapsed: number
) => value + (target - value) * (1 - Math.exp(-elapsed * rate));

/** Below this a popping cap is not drawn at all. */
export const MIN_POP = 0.01;

// A cap grown in by `scale` around the middle of its footprint.
export const scaleCap = ({ thickness, top }: CapLayout, scale: number) => {
  const [x, y, width] = top;
  const centerX = x + width / 2;
  const centerY = y + thickness + width / 2;
  const size = width * scale;
  return {
    thickness: thickness * scale,
    top: [
      centerX - size / 2,
      centerY - size / 2 - thickness * scale,
      size,
      size,
    ] as const,
  };
};

// "#rrggbb" to sRGB channels from 0 to 1.
export const hexToRgb = (hex: string) => {
  const channel = (start: number) =>
    Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)] as const;
};

// An icon's box in the card, ignoring transforms (its lift).
const offsetIn = (element: HTMLElement, root: HTMLElement) => {
  let x = 0;
  let y = 0;
  let current: HTMLElement | null = element;
  while (current && current !== root) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return [x, y, element.offsetWidth, element.offsetHeight] as const;
};

// Each picture is a square top over its front wall. The cap stands on the
// same spot of the desk, its foot where the picture's ends, and rises above
// the picture by as much as it is thicker.
export const measureCaps = (root: HTMLElement): CapLayout[] | null => {
  const icons = [
    ...root.querySelectorAll<HTMLElement>(`[${KEYCAP_ATTRIBUTE}]`),
  ].map((icon) => offsetIn(icon, root));
  // Until every picture has loaded, its box has no height to measure.
  if (
    icons.length === 0 ||
    icons.some(([, , width, height]) => height <= width)
  ) {
    return null;
  }
  return icons.map(([x, y, width, height]) => {
    const thickness = width * THICKNESS_SHARE;
    return {
      thickness,
      top: [x, y + height - width - thickness, width, width] as const,
    };
  });
};
