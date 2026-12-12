export type BagStickerPhase = "entering" | "in" | "leaving" | "out";

export interface BagSticker {
  angle: number;
  /** Seconds before it starts leaving or entering. */
  delay: number;
  halfHeight: number;
  halfWidth: number;
  home: { angle: number; x: number; y: number };
  /** Which sticker picture it shows: pile copies repeat the pictures. */
  image: number;
  phase: BagStickerPhase;
  va: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

export interface BagFinger {
  /** 0 lifted, ~0.5 hovering, 1 pressed. */
  amount: number;
  x: number;
  y: number;
}

export interface BagPileSlot {
  angle: number;
  /** Sticker height in px; widths follow each picture. */
  height: number;
  x: number;
  y: number;
}

export interface BagSimulation {
  /** Film height per cell, row-major from the top-left, in px. */
  readonly film: Float32Array;
  /** Mean film height over the pocket: how full the bag looks. */
  readonly fill: number;
  readonly finger: BagFinger;
  /** Whether anything still moves; the caller may sleep when it is false. */
  isActive: () => boolean;
  /** The bag's own acceleration on the desk, local px/s², for one step. */
  setAcceleration: (ax: number, ay: number) => void;
  setFinger: (x: number, y: number, target: number) => void;
  /** Pours the stickers out of the zip (true) or back in (false). */
  setOpen: (open: boolean, options?: { immediate?: boolean }) => void;
  /** Parts the closed zip a little, as a hovering pointer teases it open. */
  setPeek: (peek: boolean) => void;
  step: (dt: number) => void;
  readonly stickers: readonly BagSticker[];
  /** Bumps whenever a sticker moves, so the renderer redraws its pile. */
  readonly stickersVersion: number;
  /** The furthest the zip has parted: 0 zipped shut, 1 wide open. */
  readonly zipOpen: number;
  /** How far each zip segment has parted, end to end (see `swag-zip`). */
  readonly zipProfile: Float32Array;
  /** Where the closing fingertip is along the zip (0..1), or -1. */
  readonly zipSlider: number;
}
