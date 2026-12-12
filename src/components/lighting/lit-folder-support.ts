import type { BoardGlow, FolderMaterial, FolderOptics } from "@/cards/registry";
import type { FolderCardPreview, FolderLogoInput } from "./folder-renderer";

export interface FolderLightingProps {
  boardBase?: string;
  cardPreviews?: readonly FolderCardPreview[];
  glows?: BoardGlow[];
  isExpanded?: boolean;
  isPeeking?: boolean;
  logo?: FolderLogoInput;
  material: FolderMaterial;
  onReadyChange?: (ready: boolean) => void;
  optics?: FolderOptics;
  papers: number;
  pattern?: "grid";
  tint?: string;
}

const EMPTY_BULGE = 0.6;
const BULGE_PER_PAPER = 0.9;
const MAX_BULGE = 6;
const BULGE_RATE = 7;
export const MOTION_WAKE_MS = 750;
/**
 * A folder lit after the scene is on screen fades its glass in over its CSS
 * look, and the cover drops that look only once the glass covers it.
 */
export const LATE_FADE_MS = 300;
export const POSE_SETTLE_MS = 120;

export const bulgeFor = (papers: number) =>
  papers > 0 ? Math.min(MAX_BULGE, 2 + papers * BULGE_PER_PAPER) : EMPTY_BULGE;

export const easeToward = (
  current: number,
  target: number,
  elapsed: number
) => {
  const next =
    current + (target - current) * (1 - Math.exp(-elapsed * BULGE_RATE));
  return Math.abs(target - next) <= 0.01 ? target : next;
};
