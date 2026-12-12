import { type RefObject, useEffect, useRef } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import {
  buildPlaneMatrix,
  type LocalPlanePose,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleHoverChargePose,
  stepLocalPlanePose,
} from "@/lib/plane-flight";
import { wakeLamp } from "./desk-lamp";
import { runLitSurface } from "./lit-surface";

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

interface LitPaperPlaneProps {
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
const UNFOLD_DURATION_S = 1.05;
const FLAT_HOLD_S = 0.08;
const REFOLD_DURATION_S = 1.15;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smoothstep01 = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const posesDiffer = (a: LocalPlanePose, b: LocalPlanePose): boolean =>
  a.lift !== b.lift ||
  a.glide !== b.glide ||
  a.pitch !== b.pitch ||
  a.roll !== b.roll ||
  a.opacity !== b.opacity ||
  a.shadowOpacity !== b.shadowOpacity;

/**
 * Draws the resting/hovering 3D rigid-origami paper airplane on the desk in
 * WebGPU (4x MSAA + depth buffer + analytical Gaussian desk shadow + Cycles UV
 * maps & PRT), and plays a real-time unfold -> flat sheet -> refold transition
 * whenever `variant` changes.
 */
export const LitPaperPlane = ({
  interactionRef,
  onReady,
  onSettledOnDesk,
  variant,
  wakeSignal,
}: LitPaperPlaneProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);
  const onSettledOnDeskRef = useRef(onSettledOnDesk);
  const targetVariantRef = useRef<PaperPlaneVariant>(variant);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    onSettledOnDeskRef.current = onSettledOnDesk;
  }, [onSettledOnDesk]);

  useEffect(() => {
    targetVariantRef.current = variant;
    wakeLamp();
  }, [variant]);

  useEffect(() => {
    if (wakeSignal > 0) {
      wakeLamp();
    }
  }, [wakeSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }

    let pose: LocalPlanePose = REST_LOCAL_POSE;
    let hoverAgeSec = 0;

    // Live unfold -> refold state machine.
    let activeVariant: PaperPlaneVariant = targetVariantRef.current;
    let foldProgress = 1;
    let morphPhase: "idle" | "unfolding" | "flat-hold" | "refolding" = "idle";
    let flatHoldElapsed = 0;

    // Note: Do NOT register a rectangular `DeskCaster` box proxy here!
    // `desk-proxies` only supports box/circle/folder shapes, which would cast a
    // giant 416 x 232 tilted rectangle onto neighboring lower-z cards (RBC,
    // Mintlify, MacBook). Instead, `LitPaperPlane`'s own 16-sample 3D mesh
    // shadow canvas (`zIndex: 6`) already casts the exact triangular origami
    // silhouette naturally onto both the desk and lower-z items underneath it,
    // while `receiverHeight` still receives shadows from higher-z items above.
    const stop = runLitSurface({
      attach: async (signal) => {
        const { attachPaperPlane } = await import("./plane-renderer");
        return attachPaperPlane(canvas, signal);
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) => {
        const { away } = interactionRef.current;
        const spanW = width + PLANE_SHADOW_MARGIN * 2;
        const spanH = height + PLANE_SHADOW_MARGIN * 2;
        const cx = width * 0.5;
        const cy = height * 0.5;
        surface.render({
          bodyOpacity: away ? 0 : pose.opacity,
          camera: { x: cx, y: cy + PLANE_EYE_OFFSET_Y, z: PLANE_PERSPECTIVE },
          fadeShadowBorder: true,
          foldProgress,
          intensity,
          light,
          pixelHeight: Math.round(spanH * pixelScale),
          pixelWidth: Math.round(spanW * pixelScale),
          planePos: { x: cx + pose.glide, y: cy, z: pose.lift },
          rig,
          rotation: buildPlaneMatrix(0, pose.pitch, pose.roll),
          scale: 1,
          shadowMargin: PLANE_SHADOW_MARGIN,
          shadowOpacity: away ? 0 : pose.shadowOpacity,
          shadows,
          variant: activeVariant,
          viewport: {
            height: spanH,
            width: spanW,
            x: -PLANE_SHADOW_MARGIN,
            y: -PLANE_SHADOW_MARGIN,
          },
        });
        if (!away) {
          onSettledOnDeskRef.current?.();
        }
      },
      element,
      holdsEntrance: true,
      label: "Paper plane lighting",
      onReady: () => onReadyRef.current(),
      overhang: PLANE_SHADOW_MARGIN,
      receiverHeight: () => Math.max(0, pose.lift) + 28 * foldProgress,
      step: (elapsed) => {
        const dt = Math.min(Math.max(elapsed, 0), 0.05);
        const state = interactionRef.current;
        const desired = targetVariantRef.current;

        if (state.away) {
          hoverAgeSec = 0;
          activeVariant = desired;
          foldProgress = 1;
          morphPhase = "idle";
          pose = REST_LOCAL_POSE;
          state.livePose = pose;
          return [
            0,
            0,
            0,
            0,
            0,
            0,
            1,
            activeVariant === "arrowhead" ? 1 : 0,
            1,
          ];
        }

        // Detect variant change -> initiate real-time unfold -> flat sheet -> refold!
        if (desired !== activeVariant) {
          if (prefersReducedMotion()) {
            activeVariant = desired;
            foldProgress = 1;
            morphPhase = "idle";
          } else if (morphPhase === "idle" || morphPhase === "refolding") {
            morphPhase = "unfolding";
          }
        }

        if (morphPhase !== "idle") {
          hoverAgeSec = 0;
          if (morphPhase === "unfolding") {
            foldProgress = clamp01(foldProgress - dt / UNFOLD_DURATION_S);
            if (foldProgress <= 0) {
              foldProgress = 0;
              activeVariant = desired;
              flatHoldElapsed = 0;
              morphPhase = "flat-hold";
            }
          } else if (morphPhase === "flat-hold") {
            activeVariant = desired;
            flatHoldElapsed += dt;
            if (flatHoldElapsed >= FLAT_HOLD_S) {
              morphPhase = "refolding";
            }
          } else if (morphPhase === "refolding") {
            if (desired === activeVariant) {
              foldProgress = clamp01(foldProgress + dt / REFOLD_DURATION_S);
              if (foldProgress >= 1) {
                foldProgress = 1;
                morphPhase = "idle";
              }
            } else {
              morphPhase = "unfolding";
            }
          }

          // Flat steps (0..0.50) happen level on the desk; as the fuselage folds
          // in half (0.50..1.00), lean naturally onto its side (like real hands
          // creasing the body against the desk) so it never turns razor edge-on!
          const sideLeanMix = smoothstep01((foldProgress - 0.46) / 0.4);
          const settleMix = smoothstep01((foldProgress - 0.82) / 0.18);
          const morphRoll =
            REST_ROLL_RAD * (1.18 * sideLeanMix - 0.18 * settleMix);
          const morphTarget: LocalPlanePose = {
            glide: 0,
            lift: (1 - settleMix) * 8,
            opacity: 1,
            pitch: 0.06 * Math.sin(foldProgress * Math.PI),
            roll: morphRoll,
            shadowOpacity: 0.94 + 0.06 * settleMix,
          };
          pose = stepLocalPlanePose(pose, morphTarget, dt, 14);
          state.livePose = pose;
          wakeLamp();

          return [
            pose.lift,
            pose.glide,
            pose.pitch,
            pose.roll,
            pose.opacity,
            pose.shadowOpacity,
            0,
            activeVariant === "arrowhead" ? 1 : 0,
            foldProgress,
          ];
        }

        let target = REST_LOCAL_POSE;
        let easeRate = 12;
        if (state.takeoffPose) {
          target = state.takeoffPose;
        } else if (state.pressedPose) {
          target = state.pressedPose;
          easeRate = 18;
        } else if (state.hovered) {
          hoverAgeSec += dt;
          target = sampleHoverChargePose(hoverAgeSec);
          easeRate = 11;
          wakeLamp();
        } else {
          hoverAgeSec = 0;
          easeRate = 9.5;
        }

        pose = stepLocalPlanePose(pose, target, elapsed, easeRate);
        state.livePose = pose;
        if (posesDiffer(pose, target)) {
          wakeLamp();
        }

        return [
          pose.lift,
          pose.glide,
          pose.pitch,
          pose.roll,
          pose.opacity,
          pose.shadowOpacity,
          0,
          activeVariant === "arrowhead" ? 1 : 0,
          foldProgress,
        ];
      },
      warmOffscreen: true,
    });

    return () => {
      stop();
    };
  }, [interactionRef]);

  return (
    <canvas
      className="pointer-events-none absolute max-w-none"
      data-glass-skip=""
      ref={canvasRef}
      style={{
        height: `calc(100% + ${PLANE_SHADOW_MARGIN * 2}px)`,
        left: -PLANE_SHADOW_MARGIN,
        top: -PLANE_SHADOW_MARGIN,
        width: `calc(100% + ${PLANE_SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
