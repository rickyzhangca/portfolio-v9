import type { GlassOptics } from "@/components/liquid-glass/glass-layer";

// Heavy frost smears the bent image into stripes. The rim mirrors nothing:
// its delayed surroundings snapshot would trail a tooltip following the pointer.
export const TIP_TINT = 0.4;
export const TIP_BLUR = 3;
export const TIP_OPTICS: GlassOptics = {
  borderAlpha: 0.55,
  borderColor: "#ffffff",
  dispersion: 0.1,
  light: 0.9,
  mirror: 0,
  refraction: 1,
};

export const POP_TRANSITION = {
  bounce: 0.24,
  duration: 0.36,
  type: "spring",
} as const;
