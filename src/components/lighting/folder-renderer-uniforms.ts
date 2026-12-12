import type {
  BoardGlow,
  CoverLogoFinish,
  FolderMaterial,
  FolderOptics,
} from "@/cards/registry";
import {
  computeLightmapColorMatrix,
  hexToSrgb,
  type hexToTintRgb,
} from "./folder-renderer-color";
import { GLOW_RESPONSE, SHAPE_MARGIN } from "./folder-renderer-constants";
import {
  LOGO_FINISHES,
  MATERIALS,
  SURFACE_MAX_SLOPE,
} from "./folder-renderer-materials";
import type {
  AttachFolderOptions,
  FolderFrame,
  FolderLogoInput,
} from "./folder-renderer-types";

export interface FolderUniformContext {
  glows: readonly BoardGlow[];
  hasGridPattern: boolean;
  isArticleStack: boolean;
  isTransmissive: boolean;
  lmMat: ReturnType<typeof computeLightmapColorMatrix>;
  logo: FolderLogoInput | null;
  logoFinish: (typeof LOGO_FINISHES)[CoverLogoFinish] | null;
  look: (typeof MATERIALS)[FolderMaterial];
  maxSlope: number;
  optics: FolderOptics | null;
  opticTint: ReturnType<typeof hexToSrgb>;
}

export const packFolderUniforms = (
  data: Float32Array,
  frame: FolderFrame,
  {
    glows,
    hasGridPattern,
    isArticleStack,
    isTransmissive,
    lmMat,
    logo,
    logoFinish,
    look,
    maxSlope,
    optics,
    opticTint,
  }: FolderUniformContext,
  tint: ReturnType<typeof hexToTintRgb>,
  boardBaseRgb: ReturnType<typeof hexToSrgb>,
  liveCount: number
) => {
  data.set([
    // 0..3: sizeAndMode
    frame.width,
    frame.height,
    frame.intensity,
    look.surface,
    // 4..7: light
    frame.rig.pointLamp.x,
    frame.rig.pointLamp.y,
    frame.rig.pointLamp.z,
    SHAPE_MARGIN,
    // 8..11: seedBulgeNocturne
    frame.seed.x,
    frame.seed.y,
    frame.bulge,
    frame.nocturne,
    // 12..15: logoRect
    logo?.rect.x ?? 0,
    logo?.rect.y ?? 0,
    logo?.rect.width ?? 0,
    logo?.rect.height ?? 0,
    // 16..19: logoFinish
    logoFinish?.relief ?? 0,
    logoFinish?.gloss ?? 0,
    logoFinish?.shininess ?? 1,
    logoFinish?.tint ?? 0,
    // 20..23: tint
    tint[0],
    tint[1],
    tint[2],
    look.tint ?? 0,
    // 24..27: lobes
    look.broad[0],
    look.broad[1],
    look.sharp[0],
    look.sharp[1],
    // 28..31: shading
    look.shade[0],
    look.shade[1],
    look.rim.height,
    look.rim.strength,
    // 32..35: effects
    look.rim.back ?? 0,
    look.sparkle ?? 0,
    maxSlope,
    frame.receiverZ,
    // 36..39: response
    glows.length > 0 ? GLOW_RESPONSE : 0,
    logoFinish?.glow ?? 0,
    logoFinish?.metal ?? 0,
    logoFinish?.lightness ?? 0,
    // 40..43: optics
    isTransmissive ? 1 : 0,
    optics?.density ?? 0,
    optics?.maxFrostPx ?? 0,
    optics?.pipeGlow ?? 0,
    // 44..47: opticTint
    opticTint[0],
    opticTint[1],
    opticTint[2],
    frame.nocturneGlow,
    // 48..51: viewAndPattern
    frame.viewCenter.x,
    frame.viewCenter.y,
    hasGridPattern ? 1 : 0,
    isArticleStack ? 1 : 0,
    // 52..55: boardBase
    boardBaseRgb[0],
    boardBaseRgb[1],
    boardBaseRgb[2],
    liveCount,
    // 56..67: lightmapColorMatrix rows
    lmMat[0],
    lmMat[1],
    lmMat[2],
    0,
    lmMat[3],
    lmMat[4],
    lmMat[5],
    0,
    lmMat[6],
    lmMat[7],
    lmMat[8],
    0,
  ]);
};

export const createFolderUniformContext = ({
  cardPreviews,
  glows,
  logo,
  material,
  optics,
  pattern,
}: Pick<
  AttachFolderOptions,
  "cardPreviews" | "glows" | "logo" | "material" | "optics" | "pattern"
>): FolderUniformContext => {
  const look = MATERIALS[material];
  const logoFinish = logo ? LOGO_FINISHES[logo.finish] : null;
  const isArticleStack = cardPreviews[0]?.kind === "article";
  const hasGridPattern = pattern === "grid";
  const opticTint = hexToSrgb(optics?.tint);
  const lmMat = computeLightmapColorMatrix(optics?.tint);
  const maxSlope = Math.max(
    0.25,
    SURFACE_MAX_SLOPE[material] + Math.abs(logoFinish?.relief ?? 0) * 1.1
  );

  const isTransmissive = optics !== null;

  return {
    glows,
    hasGridPattern,
    isArticleStack,
    isTransmissive,
    lmMat,
    logo,
    logoFinish,
    look,
    maxSlope,
    optics,
    opticTint,
  };
};
