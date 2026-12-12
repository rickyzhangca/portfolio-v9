import type { RefObject } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import type { LocalPlanePose, ScreenPoint } from "@/lib/plane-flight";

export type PlaneFlightMode = "takeoff" | "landing";

export interface PlaneFlightOverlayProps {
  /** Initial resting/hover pose snapshot when takeoff begins. */
  initialPose?: LocalPlanePose;
  mode: PlaneFlightMode;
  /** Called right after the overlay paints its first frame so the desk card can hide cleanly. */
  onAttached?: () => void;
  onComplete: () => void;
  /** Desk plane element (`[data-paper-plane]`) used to measure exact resting center. */
  originRef: RefObject<HTMLElement | null>;
  /** Optional handle to the portal root for synchronous same-frame handoff hiding. */
  overlayRootRef?: RefObject<HTMLDivElement | null>;
  /** Canvas scale at takeoff/landing so the flying plane matches the desk 1:1. */
  scale: number;
  /** Initial screen center captured right before takeoff begins. */
  startPoint: ScreenPoint;
  /** True when WebGPU desk lighting is active (uses the shared 3D GPU mesh). */
  useGpu: boolean;
  /** Active origami variant (`arrowhead` or `basic-dart`). */
  variant: PaperPlaneVariant;
}
