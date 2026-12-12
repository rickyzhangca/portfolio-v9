import type { Camera, Point, Size } from "@/lib/time-machine";
import type { useTimeMachineState } from "./time-machine-state";

export type FrameEnv = Pick<
  ReturnType<typeof useTimeMachineState>,
  | "buttonsRef"
  | "camera"
  | "closeButtonRef"
  | "closeIconRef"
  | "closeRef"
  | "depthLeftRef"
  | "depthRightRef"
  | "geometry"
  | "glassScene"
  | "labelsRef"
  | "lifts"
  | "newerRef"
  | "olderRef"
  | "pushFrom"
  | "reducedMotion"
  | "rimsRef"
  | "shadowsRef"
  | "veilsRef"
  | "viewport"
  | "windowsRef"
> & { canvas: HTMLElement | null };

export interface WindowLift {
  grow: number;
  light: number;
  place: (point: Point) => Point;
}

export interface FrameValues {
  crop: number;
  from: number;
  getLift: (index: number, origin: Point, size: Size) => WindowLift;
  motionShare: number;
  opened: number;
  push: number;
  radius: number;
  scale: number;
  timelineLight: number;
  view: Camera;
}
