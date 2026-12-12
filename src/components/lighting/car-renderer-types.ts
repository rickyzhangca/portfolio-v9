import type { CarGlow } from "./car-glow";
import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

/** The car's photo and the maps the lamp reads, all the same size. */
export interface CarMaps {
  normal: string;
  photo: string;
  prt: string;
  surface: string;
}

export interface CarFrame {
  /** Whether the car draws its wide z = 0 body shadow itself. */
  drawBodyShadow: boolean;
  /** The car's own lights, in canvas local px. */
  glow: CarGlow["lights"];
  /** Canvas size in local px. */
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  /** The photo's rectangle in the canvas, in local px. */
  rect: readonly [x: number, y: number, width: number, height: number];
  /** World-consistent StudioRig shifted into canvas-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  surfaceHeight: number;
  width: number;
}

export interface CarSurface {
  destroy: () => void;
  render: (frame: CarFrame) => void;
}
