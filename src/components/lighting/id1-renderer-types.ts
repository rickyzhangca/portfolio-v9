import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

export interface Id1Frame {
  /** How far the top proud TX-6 copy button has depressed in 3D Z, in local px. */
  copyDip: number;
  /** Whether the shader draws the unit's own z = 0 desk shadow. */
  drawDeskShadow: boolean;
  /** How far the 3 paddles' free edges have dropped, in local px. */
  drops: readonly [number, number, number];
  /** The display brightening: 0 at rest, 1 under the pointer. */
  glow: number;
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  /** How far the bottom proud TX-6 mail button has depressed in 3D Z, in local px. */
  mailDip: number;
  /** The canvas's margin around the card, in local px. */
  margin: number;
  pixelHeight: number;
  pixelWidth: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface Id1Surface {
  destroy: () => void;
  render: (frame: Id1Frame) => void;
}
