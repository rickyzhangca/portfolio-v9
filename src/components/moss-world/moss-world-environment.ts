const DESK_ALT_EXP = 3.0;
const DESK_MAX_TILT_DEG = 12;
const DESK_MAX_SHIFT_V = 0.045;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const computeDeskTransform = (alt: number, vh: number): string => {
  const scale = Math.exp(-DESK_ALT_EXP * alt);
  const frac = clamp(alt / 0.55, 0, 1);
  const tiltDeg = DESK_MAX_TILT_DEG * Math.sin(frac * Math.PI * 0.5);
  const shiftY = DESK_MAX_SHIFT_V * frac * vh;
  return `perspective(1100px) translate3d(0, ${shiftY.toFixed(2)}px, 0) rotateX(${tiltDeg.toFixed(3)}deg) scale(${scale.toFixed(4)})`;
};

export const computePierceMist = (alt: number): number => {
  if (alt <= 0.002 || alt >= 0.998) {
    return 0;
  }
  const d = (alt - 0.48) / 0.1;
  const edgeTaper = clamp(alt / 0.14, 0, 1) * clamp((1 - alt) / 0.18, 0, 1);
  return Math.exp(-(d * d)) * edgeTaper;
};

export const computeAscentZ = (alt: number): number => -(1 - alt) * 2600;

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const getViewportSize = (): { height: number; width: number } =>
  typeof window === "undefined"
    ? { height: 900, width: 1440 }
    : {
        height: Math.max(1, window.innerHeight),
        width: Math.max(1, window.innerWidth),
      };
