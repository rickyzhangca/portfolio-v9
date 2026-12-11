import { type RefObject, useEffect, useRef } from "react";
import { BASIC_DART_PLAN } from "@/lib/origami-plane";
import {
  buildPlaneMatrix,
  type LocalPlanePose,
  PRESSED_LOCAL_POSE,
  REST_LOCAL_POSE,
  sampleHoverChargePose,
  stepLocalPlanePose,
} from "@/lib/plane-flight";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import { runLitSurface } from "./lit-surface";

export interface PlaneInteractionState {
  /** True from the instant takeoff starts until landing finishes back on the desk. */
  away: boolean;
  hovered: boolean;
  /** Snapshot of the live eased pose read on click so flight starts seamlessly. */
  livePose: LocalPlanePose;
  pressed: boolean;
}

interface LitPaperPlaneProps {
  interactionRef: RefObject<PlaneInteractionState>;
  onReady: () => void;
  /** Bumped whenever interactionRef changes so the lamp loop wakes immediately. */
  wakeSignal: number;
}

/** Room around the plane for its 3D shadow and elevated hover lift, in local px. */
const SHADOW_MARGIN = 216;
const PERSPECTIVE = 1000;
/** Subtle south-of-zenith eye offset so resting contact stays tight with zero gap. */
const EYE_OFFSET_Y = 38;

const posesDiffer = (a: LocalPlanePose, b: LocalPlanePose): boolean =>
  a.lift !== b.lift ||
  a.glide !== b.glide ||
  a.pitch !== b.pitch ||
  a.roll !== b.roll ||
  a.opacity !== b.opacity ||
  a.shadowOpacity !== b.shadowOpacity;

/**
 * Draws the resting/hovering 3D rigid-origami Basic Dart on the desk in WebGPU
 * (4x MSAA + depth buffer + analytical Gaussian desk shadow). During takeoff
 * and landing, hides cleanly while `PlaneFlightOverlay` flies across the whole
 * viewport with the exact same shared 3D mesh & sheet textures.
 */
export const LitPaperPlane = ({
  interactionRef,
  onReady,
  wakeSignal,
}: LitPaperPlaneProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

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

    const unregisterCaster = registerDeskCaster(element, () => {
      const { away } = interactionRef.current;
      // Fade neighboring receiver-shadow proxy depth as the thin paper plane
      // levitates into mid-air so low-angle Nocturne strip light never casts a
      // hard dark rectangular stripe across the Thoughts folder below.
      const lift = Math.max(0, pose.lift);
      const proxyDepth = away ? 0 : 0.45 * Math.exp(-lift / 18);
      return {
        bottomZ: away ? 1000 : Math.min(lift, 14),
        depth: proxyDepth,
        planeOwned: false,
        radius: 10,
        restZ: 24,
        shape: "box",
        topZ: away ? 1000 : Math.min(lift + 22, 30),
      };
    });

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
        const spanW = width + SHADOW_MARGIN * 2;
        const spanH = height + SHADOW_MARGIN * 2;
        const cx = width * 0.5;
        const cy = height * 0.5;
        surface.render({
          bodyOpacity: away ? 0 : pose.opacity,
          camera: { x: cx, y: cy + EYE_OFFSET_Y, z: PERSPECTIVE },
          fadeShadowBorder: true,
          intensity,
          light,
          pixelHeight: Math.round(spanH * pixelScale),
          pixelWidth: Math.round(spanW * pixelScale),
          planePos: { x: cx + pose.glide, y: cy, z: pose.lift },
          rig,
          rotation: buildPlaneMatrix(0, pose.pitch, pose.roll),
          scale: 1,
          shadowMargin: SHADOW_MARGIN,
          shadowOpacity: away ? 0 : pose.shadowOpacity,
          shadows,
          viewport: {
            height: spanH,
            width: spanW,
            x: -SHADOW_MARGIN,
            y: -SHADOW_MARGIN,
          },
        });
      },
      element,
      holdsEntrance: true,
      label: "Paper plane lighting",
      onReady: () => onReadyRef.current(),
      overhang: SHADOW_MARGIN,
      receiverHeight: () =>
        Math.max(0, pose.lift) + BASIC_DART_PLAN.ridgeMaxZ * 0.65,
      step: (elapsed) => {
        const state = interactionRef.current;
        if (state.away) {
          hoverAgeSec = 0;
          pose = REST_LOCAL_POSE;
          state.livePose = pose;
          return [0, 0, 0, 0, 0, 0, 1];
        }

        let target = REST_LOCAL_POSE;
        let easeRate = 12;
        if (state.pressed) {
          // Hold current altitude pullback when pressing mid-levitation.
          target = {
            ...PRESSED_LOCAL_POSE,
            lift: Math.max(PRESSED_LOCAL_POSE.lift, pose.lift * 0.65),
          };
          easeRate = 18;
        } else if (state.hovered) {
          hoverAgeSec += Math.min(elapsed, 0.05);
          target = sampleHoverChargePose(hoverAgeSec);
          easeRate = 11;
          // Stay awake while actively hovered so thermal levitation & breeze breathe.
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
        ];
      },
      warmOffscreen: true,
    });

    return () => {
      unregisterCaster();
      stop();
    };
  }, [interactionRef]);

  return (
    <canvas
      className="pointer-events-none absolute max-w-none"
      data-glass-skip=""
      ref={canvasRef}
      style={{
        height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
        left: -SHADOW_MARGIN,
        top: -SHADOW_MARGIN,
        width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
