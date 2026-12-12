import type { CoverLogoFinish, FolderMaterial } from "@/cards/registry";

export interface MaterialLook {
  broad: readonly [number, number];
  rim: { back?: number; height: number; strength: number };
  shade: readonly [number, number];
  sharp: readonly [number, number];
  sparkle?: number;
  surface: number;
  tint?: number;
}

export const MATERIALS: Record<FolderMaterial, MaterialLook> = {
  cardstock: {
    broad: [5, 0.03],
    rim: { height: 1, strength: 0.1 },
    shade: [1.3, 0.97],
    sharp: [1, 0],
    surface: 0,
  },
  silicone: {
    broad: [18, 0.2],
    rim: { height: 1.8, strength: 0.09 },
    shade: [0.65, 0.985],
    sharp: [60, 0.04],
    surface: 1,
  },
  "frosted-metal": {
    broad: [10, 0.16],
    rim: { height: 0.7, strength: 0.5 },
    shade: [0.8, 0.96],
    sharp: [30, 0.04],
    sparkle: 0.1,
    surface: 2,
    tint: 0.35,
  },
  glass: {
    broad: [9, 0.05],
    rim: { back: 0.3, height: 1.1, strength: 0.55 },
    shade: [1.1, 0.95],
    sharp: [42, 0.04],
    surface: 3,
    tint: 0.3,
  },
  leather: {
    broad: [9, 0.07],
    rim: { height: 1.4, strength: 0.12 },
    shade: [1.2, 0.97],
    sharp: [30, 0.03],
    surface: 4,
  },
  kraft: {
    broad: [4, 0.06],
    rim: { height: 1, strength: 0.12 },
    shade: [1.4, 0.97],
    sharp: [1, 0],
    surface: 5,
  },
  "frosted-poly": {
    broad: [14, 0.13],
    rim: { back: 0.26, height: 1.2, strength: 0.36 },
    shade: [0.95, 0.97],
    sharp: [48, 0.04],
    surface: 6,
    tint: 0.25,
  },
};

export const SURFACE_MAX_SLOPE: Record<FolderMaterial, number> = {
  cardstock: 0.25,
  "frosted-metal": 0.1,
  "frosted-poly": 0.12,
  glass: 0.06,
  kraft: 0.3,
  leather: 1.2,
  silicone: 0.15,
};

export interface LogoFinishParams {
  glow: number;
  gloss: number;
  lightness: number;
  metal: number;
  relief: number;
  shininess: number;
  tint: number;
}

/** Kept in the lazy renderer module so Home's initial JS stays within budget. */
export const LOGO_FINISHES: Record<CoverLogoFinish, LogoFinishParams> = {
  deboss: {
    gloss: 0.04,
    glow: 0,
    lightness: 1,
    metal: 0,
    relief: -1.5,
    shininess: 10,
    tint: 0,
  },
  // Foil is pressed into the sheet as it is stamped: a shallow deboss.
  foil: {
    gloss: 0.55,
    glow: 0,
    lightness: 0,
    metal: 0,
    relief: -0.25,
    shininess: 60,
    tint: 1,
  },
  glass: {
    gloss: 0.45,
    glow: 0.9,
    lightness: 0,
    metal: 0,
    relief: 0.6,
    shininess: 140,
    tint: 0.4,
  },
  "hot-foil": {
    gloss: 0,
    glow: 0,
    lightness: 0,
    metal: 1,
    relief: -0.4,
    shininess: 1,
    tint: 1,
  },
  print: {
    gloss: 0.06,
    glow: 0,
    lightness: 0,
    metal: 0,
    relief: 0.08,
    shininess: 10,
    tint: 0,
  },
};
