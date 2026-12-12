import type {
  BoardGlow,
  CoverLogoFinish,
  FolderMaterial,
  FolderOptics,
} from "@/cards/registry";
import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

export interface FolderLogoInput {
  finish: CoverLogoFinish;
  rect: { height: number; width: number; x: number; y: number };
  src: string;
}

export type FolderCardPreview =
  | {
      imageSrc: string;
      kind: "project";
      title: string;
    }
  | {
      date?: string;
      kind: "article";
      readingMinutes?: number;
      subtitle?: string;
      title: string;
    };

export interface FolderFrame {
  boardBase?: string;
  bulge: number;
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  nocturne: number;
  nocturneGlow: number;
  pixelHeight: number;
  pixelWidth: number;
  receiverZ: number;
  rig: LocalStudioRig;
  seed: { x: number; y: number };
  shadows: readonly LocalShadowProxy[];
  tint?: string;
  viewCenter: { x: number; y: number };
  width: number;
}

export interface FolderSurface {
  destroy: () => void;
  render: (frame: FolderFrame) => void;
  /** Polls live `[data-folder-card="0..2"]` inline transforms; returns true when any pose changed. */
  syncLiveCards: () => boolean;
}

// ---------------------------------------------------------------------------
// Texture loading & canonical card layer rasterization
// ---------------------------------------------------------------------------

export interface AttachFolderOptions {
  canvas: HTMLCanvasElement;
  cardPreviews: readonly FolderCardPreview[];
  coverRepulsionEl: HTMLElement | null;
  glows: readonly BoardGlow[];
  logo: FolderLogoInput | null;
  material: FolderMaterial;
  optics: FolderOptics | null;
  pattern?: "grid";
  signal: AbortSignal;
  size: { height: number; width: number };
  stackRootEl: HTMLElement | null;
}
