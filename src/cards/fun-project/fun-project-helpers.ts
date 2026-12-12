export const KEYCAP_CLICK_MOVE_THRESHOLD_PX = 6;

export const getKeycapRef = (
  index: number,
  elements: Map<number, HTMLDivElement>,
  callbacks: Map<number, (element: HTMLDivElement | null) => void>
) => {
  let callback = callbacks.get(index);
  if (!callback) {
    callback = (element: HTMLDivElement | null) => {
      if (element) {
        elements.set(index, element);
      } else {
        elements.delete(index);
      }
    };
    callbacks.set(index, callback);
  }
  return callback;
};

const SHADOW_BASE_OPACITY = 0.08;
const SHADOW_BASE_BLUR = 8;
const SHADOW_MAX_OPACITY = 0.16;
const SHADOW_MAX_BLUR_ADD = 8;

export const getShadowStyle = (intensity: number): string => {
  const opacity =
    SHADOW_BASE_OPACITY +
    (SHADOW_MAX_OPACITY - SHADOW_BASE_OPACITY) * intensity;
  const blur = SHADOW_BASE_BLUR + SHADOW_MAX_BLUR_ADD * intensity;
  return `drop-shadow(0 ${blur / 2}px ${blur}px rgba(0,0,0,${opacity}))`;
};

const SCALE_PATTERN = /scale\(([^)]+)\)/u;
const MATRIX_PATTERN = /^matrix\(([^)]+)\)$/u;

// How far an icon has popped onto the card. Motion runs independent
// transforms such as `scale` as hardware-accelerated animations, which never
// write their frames inline, so the computed style is the live source. Inline
// `scale(...)` covers main-thread animations, and an icon with no scale at all
// has landed.
export const readPop = (element: HTMLElement | undefined) => {
  if (!element) {
    return 0;
  }
  const { scale, transform } = getComputedStyle(element);
  if (scale && scale !== "none") {
    return Math.max(0, Number.parseFloat(scale) || 0);
  }
  const matrix = MATRIX_PATTERN.exec(transform)?.[1]?.split(",");
  if (matrix) {
    const [a = "1", b = "0"] = matrix;
    return Math.hypot(Number.parseFloat(a), Number.parseFloat(b));
  }
  const match = SCALE_PATTERN.exec(element.style.transform);
  return match ? Math.max(0, Number.parseFloat(match[1] ?? "1") || 0) : 1;
};
