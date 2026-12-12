import type { BagSticker } from "@/lib/swag-bag";

/** One frame's light, in the bag's local px and linear colour. */
export interface BagLight {
  /**
   * Diffuse fill on the stickers, ink and the bag's inside. Kept apart from
   * `env`: at night the foil mirrors a dim room, but the stickers still get
   * the studio's overhead fill like every other lit surface.
   */
  ambient: readonly [number, number, number];
  /**
   * The night's horizon tube in local px (`z` its height), how far into the
   * night the room is (0..1) and the rig's glow.
   */
  strip: {
    a: { x: number; y: number; z: number };
    b: { x: number; y: number; z: number };
    glow: number;
    night: number;
    /** Screen px per local px. */
    scale: number;
  };
  /** Ambient strength of the studio room, 1 by day. */
  env: number;
  envTint: readonly [number, number, number];
  keyColor: readonly [number, number, number];
  /** The key light's position; z is its height above the desk. */
  keyPosition: { x: number; y: number; z: number };
  /**
   * The studio rig's `look`: the horizon strip's colour-temperature tint
   * (rgb) and the render pass (w, 1 draws the film's normals as colour).
   */
  look: readonly [number, number, number, number];
}

export interface BagFrame {
  /**
   * The canvas under the loose stickers. It gets the strip above the
   * parting zip, so stickers rise out of the slit over the back half of the
   * zip and under the front half. Without it the whole bag is one canvas.
   */
  back: HTMLCanvasElement | null;
  film: Float32Array;
  fill: number;
  finger: { amount: number; x: number; y: number };
  light: BagLight;
  /** Device px per local px. */
  pixelScale: number;
  /** Stickers in the bag, bottom of the pile first. */
  stickers: readonly BagSticker[];
  stickersVersion: number;
  /** How far each zip segment has parted (see `swag-zip`). */
  zipProfile: Float32Array;
}

export interface BagPrint {
  title: string;
}

/**
 * The film's folds, baked in Blender: grey, one texel per `cell` local px,
 * mid grey 0 and `levels` grey levels per px.
 */
export interface BagFolds {
  cell: number;
  image: HTMLImageElement;
  levels: number;
}

export interface SwagBagRenderer {
  destroy: () => void;
  /** Whether the context was lost; the caller falls back to the DOM bag. */
  isLost: () => boolean;
  render: (frame: BagFrame) => void;
}
