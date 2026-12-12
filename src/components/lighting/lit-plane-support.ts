import type { RefObject } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import type { LocalPlanePose } from "@/lib/plane-flight";

export interface PlaneInteractionState {
  /** True from the instant takeoff starts until landing finishes back on the desk. */
  away: boolean;
  hovered: boolean;
  /** Snapshot of the live eased pose read on click so flight starts seamlessly. */
  livePose: LocalPlanePose;
  pressedPose: LocalPlanePose | null;
  /** Freeze the desk surface until the flight overlay has painted its first frame. */
  takeoffPose: LocalPlanePose | null;
}

export interface LitPaperPlaneProps {
  interactionRef: RefObject<PlaneInteractionState>;
  onReady: () => void;
  /** Fired right after a visible (`!away`) desk frame is submitted to WebGPU. */
  onSettledOnDesk?: () => void;
  /** Target origami model selected in the Playground's Variants tab. */
  variant: PaperPlaneVariant;
  /** Bumped whenever interactionRef changes so the lamp loop wakes immediately. */
  wakeSignal: number;
}

/** Room around the plane for its 3D shadow and elevated hover lift, in local px. */
export const PLANE_SHADOW_MARGIN = 264;
export const PLANE_PERSPECTIVE = 1000;
/** Subtle south-of-zenith eye offset so resting contact stays tight with zero gap. */
export const PLANE_EYE_OFFSET_Y = 38;

/** Real-time step-by-step unfold -> brief flat-sheet beat -> refold timings (seconds). */
export const UNFOLD_DURATION_S = 1.05;
export const FLAT_HOLD_S = 0.08;
export const REFOLD_DURATION_S = 1.15;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const smoothstep01 = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const posesDiffer = (a: LocalPlanePose, b: LocalPlanePose): boolean =>
  a.lift !== b.lift ||
  a.glide !== b.glide ||
  a.pitch !== b.pitch ||
  a.roll !== b.roll ||
  a.opacity !== b.opacity ||
  a.shadowOpacity !== b.shadowOpacity;
