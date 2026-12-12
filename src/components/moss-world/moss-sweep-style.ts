import type { WaveStyle } from "@/components/liquid-glass/glass-wave-model";
import { isNightTheme, paletteFor } from "./moss-sweep-shared";
import type { MossSweepDirection } from "./moss-sweep-types";

export const applyMossSweepStyle = (
  style: WaveStyle,
  direction: MossSweepDirection
): void => {
  // Zero out global pull (`exp(-r/900)`) so `moved` and `own` stay strictly
  // zero outside the refractive wave crest (`floor: 0`), preserving 100% live
  // WebGPU pixels ahead of and behind the moving glass ring.
  const dark = isNightTheme();
  style.pull = 0;
  style.anticipation = 0.08;
  style.easeX1 = 0.34;
  style.easeY1 = 0.86;
  style.easeX2 = 0.28;
  style.easeY2 = 1.0;
  style.amplitude = 28;
  style.aberration = 0.62;
  if (dark) {
    style.strength = direction === "enter" ? 0.78 : 0.74;
  } else {
    style.strength = direction === "enter" ? 0.46 : 0.44;
  }
  style.rimStrength = dark ? 0.72 : 0.56;
  style.hairlineWhite = dark ? 0.85 : 0.35;
  style.lead = dark ? 76 : 42;
  style.tail = dark ? 180 : 118;
  style.palette = paletteFor(direction);
};
