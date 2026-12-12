import type { LampPosition } from "./desk-lamp";
import type { getFrameTransformCache } from "./desk-lamp-listeners";
import type { DeskProxy } from "./desk-proxies";

export interface ShadowFrame {
  cache: ReturnType<typeof getFrameTransformCache>;
  cameraOrigin: { left: number; top: number };
  cameraScale: number;
  casterMargin: number;
  dofBackdrop: HTMLElement | null;
  dofMix: number;
  dofZ: number;
  elapsed: number;
  follow: number;
  heightPx: number;
  intensity: number;
  isSyncOnly: boolean;
  lamp: LampPosition;
  metadataVersion: number;
  nocturneMix: number;
  planeActive: boolean;
  proxies: DeskProxy[];
}

export interface RegisteredCasterMotion {
  dragLift: number;
  isDragged: boolean;
  itemRoot: Element | null;
  metadataVersion: number;
  position: { x: number; y: number } | null;
  speed: number;
}

export interface ShadowWrites {
  added: [HTMLElement, string][];
  contacts: [HTMLElement, string][];
  filters: [HTMLElement, string][];
}
