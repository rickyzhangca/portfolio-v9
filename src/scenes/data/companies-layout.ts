import { getBoardGlowGradients } from "@/cards/cover/cover-layout";
import type { BoardGlow, CoverBoard } from "@/cards/registry";

// Mintlify's green light, pooled along the top and bottom of the board.
const MINTLIFY_GLOWS: BoardGlow[] = [
  { at: { x: 0.5, y: 0 }, color: "#016642", size: { x: 1.3, y: 0.22 } },
  { at: { x: 0.5, y: 1 }, color: "#047343", size: { x: 1.4, y: 0.26 } },
];

const frostedOptics = (
  tint: string,
  tabY: number,
  density = 0.5,
  pipeGlow = 1
) => ({
  caustic: tint,
  density,
  maxFrostPx: 9,
  pipeGlow,
  tabY,
  tint,
});

export const BOARDS = {
  github: {
    accent: "#d6d6d6",
    background:
      "linear-gradient(180deg, #353535 0%, #292929 55%, #202020 100%)",
    base: "#292929",
    logoFinish: "deboss",
    logoFit: { scale: 0.92, x: 8 },
    material: "frosted-poly",
    optics: frostedOptics("#303030", 42, 0.52),
  },
  mintlify: {
    accent: "#9be8d8",
    background: `${getBoardGlowGradients(MINTLIFY_GLOWS)}, #184e45`,
    base: "#1f6156",
    glows: MINTLIFY_GLOWS,
    logoFinish: "glass",
    logoFit: { x: 8 },
    material: "glass",
    optics: frostedOptics("#2a6460", 113, 0.5, 0.92),
  },
  mosaic: {
    accent: "#d4efe3",
    background:
      "linear-gradient(180deg, #4f9a7d 0%, #43876d 55%, #38725c 100%)",
    base: "#43876d",
    logoFinish: "print",
    logoFit: { x: -7 },
    material: "frosted-poly",
    optics: frostedOptics("#5eb693", 184),
    pattern: "grid",
  },
  rbc: {
    accent: "#b8d6ff",
    background:
      "linear-gradient(180deg, #3d5c9c 0%, #324e88 55%, #2a4274 100%)",
    base: "#324e88",
    logoFinish: "hot-foil",
    logoFit: { x: 8 },
    material: "frosted-poly",
    optics: frostedOptics("#4a68a6", 149, 0.5, 1.02),
  },
  wealthsimple: {
    accent: "#e2dcd2",
    background:
      "linear-gradient(180deg, #6f6553 0%, #5c5344 55%, #4c4439 100%)",
    base: "#5c5344",
    logoFinish: "foil",
    logoFit: { scale: 1.06, x: 6, y: -10 },
    material: "frosted-poly",
    optics: frostedOptics("#877b68", 78),
  },
} satisfies Record<string, CoverBoard>;

export const GAP_X = 285;
export const GAP_Y = 18;
export const START_X = 80;
export const START_Y = 200;
