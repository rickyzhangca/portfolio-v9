import type { BadgeRotationMatrix } from "@/lib/badge-wobble";
import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

/** The badge's build, in local px. */
export interface BadgeShape {
  /** Height of each face's dome above the rim. */
  dome: number;
  /** Half the thickness at the rim. */
  halfThickness: number;
  radius: number;
  /** Width of the white rim around the photo. */
  rim: number;
}

export interface BadgeFrame {
  /** Photo indices on the front and back faces. */
  back: number;
  /** Whether the shader draws the badge's own z = 0 desk shadow. */
  drawDeskShadow: boolean;
  front: number;
  height: number;
  intensity: number;
  /** Height of the badge's middle above the desk, in local px. */
  lift: number;
  light: { x: number; y: number; z: number };
  /** The canvas's margin around the card, in local px. */
  margin: number;
  perspective: number;
  pixelHeight: number;
  pixelWidth: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  /** Orthonormal 3x3 local-to-world rotation matrix (flip + landing wobble). */
  rotation: BadgeRotationMatrix;
  shadows: readonly LocalShadowProxy[];
  shape: BadgeShape;
  width: number;
}

export interface BadgeSurface {
  destroy: () => void;
  preparePhoto: (index: number) => Promise<void>;
  render: (frame: BadgeFrame) => void;
}
