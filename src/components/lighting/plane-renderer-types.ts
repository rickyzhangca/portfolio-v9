import type { PaperPlaneVariant } from "@/lib/origami-plane";
import type { Mat3 } from "@/lib/plane-flight";
import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

export interface PlaneRenderFrame {
  bodyOpacity: number;
  camera: { x: number; y: number; z: number };
  fadeShadowBorder: boolean;
  foldProgress: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  planePos: { x: number; y: number; z: number };
  rig: LocalStudioRig;
  rotation: Mat3;
  scale: number;
  shadowMargin: number;
  shadowOpacity: number;
  shadows: readonly LocalShadowProxy[];
  variant: PaperPlaneVariant;
  viewport: { height: number; width: number; x: number; y: number };
}

export interface PaperPlaneSurface {
  destroy: () => void;
  prepareVariant: (variant: PaperPlaneVariant) => Promise<void>;
  render: (frame: PlaneRenderFrame) => void;
}
