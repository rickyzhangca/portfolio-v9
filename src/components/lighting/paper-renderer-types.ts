import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

/** How much of each texture layer a sheet has: 0 is none, 1 the shader's own amount. */
export interface PaperTexture {
  fibres: number;
  pulp: number;
  wrinkles: number;
}

export interface PaperFrame {
  curl: number;
  curlCorner: { x: number; y: number };
  curlRadius: number;
  /** How glossy the coating is; only drawn when a gloss canvas exists. */
  gloss: number;
  height: number;
  intensity: number;
  kind: "sheet" | "sticky";
  light: { x: number; y: number; z: number };
  /** Canvas overhang past the paper on each side, in local px. */
  margin: number;
  pixelHeight: number;
  pixelWidth: number;
  radius: number;
  /** Height of this sheet's top face above z = 0, in local px. */
  receiverZ: number;
  /** Scales every texture layer's relief. */
  relief: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  seed: { x: number; y: number };
  shadows: readonly LocalShadowProxy[];
  texture: PaperTexture;
  width: number;
}

export interface PaperSurface {
  destroy: () => void;
  render: (frame: PaperFrame) => void;
}

export interface PaperStage {
  bakeBindGroup: GPUBindGroup | null;
  bakedFibres: number;
  bakedHeight: number;
  bakedLocalHeight: number;
  bakedLocalWidth: number;
  bakedMargin: number;
  bakedPulp: number;
  bakedSeedX: number;
  bakedSeedY: number;
  bakedTexture: GPUTexture | null;
  bakedWidth: number;
  bakedWrinkles: number;
  bindGroup: GPUBindGroup;
  buffer: GPUBuffer;
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  stage: number;
}
