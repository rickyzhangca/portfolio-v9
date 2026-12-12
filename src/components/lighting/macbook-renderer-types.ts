import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

export interface LitImage {
  kind: "lid" | "sticker";
  src: string;
}

export interface LitQuad {
  height: number;
  /** Height above the surface below, in local px. */
  lift: number;
  /** Room for the shadow around the image, in local px. */
  pad: number;
  width: number;
  x: number;
  y: number;
}

export interface MacbookFrame {
  /** Whether the lid draws its own z = 0 shadow (true when focused or plane unavailable). */
  drawDeskShadow: boolean;
  /** Canvas size in local (untransformed CSS) px. */
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  /** One per image, in the order the renderer was created with. */
  quads: LitQuad[];
  /** Lid top height above z = 0 in local px. */
  receiverZ: number;
  /** World-consistent StudioRig shifted into canvas-local px. */
  rig: LocalStudioRig;
  /** Canvas margin offset to shift container-local proxies into canvas space. */
  shadowOffset: number;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface MacbookRenderer {
  destroy: () => void;
  /** Settles when the GPU device goes away, e.g. after a driver reset. */
  lost: Promise<unknown>;
  render: (frame: MacbookFrame) => void;
  sizes: { height: number; width: number }[];
}
