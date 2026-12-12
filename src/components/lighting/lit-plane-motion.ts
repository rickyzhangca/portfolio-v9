import type { MutableRefObject, RefObject } from "react";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import {
  type LocalPlanePose,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleHoverChargePose,
  stepLocalPlanePose,
} from "@/lib/plane-flight";
import { wakeLamp } from "./desk-lamp";
import {
  clamp01,
  FLAT_HOLD_S,
  type PlaneInteractionState,
  posesDiffer,
  prefersReducedMotion,
  REFOLD_DURATION_S,
  smoothstep01,
  UNFOLD_DURATION_S,
} from "./lit-plane-support";

/**
 * The plane's live pose and its unfold -> refold state machine. Its fields
 * are read every frame by the surface's draw and receiver height.
 */
export const createPlaneMotion = (
  interactionRef: RefObject<PlaneInteractionState>,
  targetVariantRef: MutableRefObject<PaperPlaneVariant>
) => {
  let pose: LocalPlanePose = REST_LOCAL_POSE;
  let hoverAgeSec = 0;

  // Live unfold -> refold state machine.
  let activeVariant: PaperPlaneVariant = targetVariantRef.current;
  let foldProgress = 1;
  let morphPhase: "idle" | "unfolding" | "flat-hold" | "refolding" = "idle";
  let flatHoldElapsed = 0;

  const step = (elapsed: number) => {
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
      return [0, 0, 0, 0, 0, 0, 1, activeVariant === "arrowhead" ? 1 : 0, 1];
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
      const morphRoll = REST_ROLL_RAD * (1.18 * sideLeanMix - 0.18 * settleMix);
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
  };

  return {
    get activeVariant() {
      return activeVariant;
    },
    get foldProgress() {
      return foldProgress;
    },
    get pose() {
      return pose;
    },
    step,
  };
};
