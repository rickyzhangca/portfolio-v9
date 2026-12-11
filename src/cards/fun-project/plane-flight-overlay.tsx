import { type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import {
  getEffectiveLampHeight,
  getLampPointer,
  getStudioRig,
} from "@/components/lighting/desk-lamp";
import type { LocalShadowProxy } from "@/components/lighting/desk-proxies";
import { projectStudioRigToLocal } from "@/components/lighting/lighting-rig";
import type { PaperPlaneSurface } from "@/components/lighting/plane-renderer";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import {
  buildPlaneMatrix,
  type FlightFramePose,
  HOVER_LOCAL_POSE,
  type LocalPlanePose,
  PLANE_LANDING_DURATION_MS,
  PLANE_TAKEOFF_DURATION_MS,
  type ScreenPoint,
  sampleLandingFlight,
  sampleTakeoffFlight,
} from "@/lib/plane-flight";

export type PlaneFlightMode = "takeoff" | "landing";

export interface PlaneFlightOverlayProps {
  /** Initial resting/hover pose snapshot when takeoff begins. */
  initialPose?: LocalPlanePose;
  mode: PlaneFlightMode;
  /** Called right after the overlay paints its first frame so the desk card can hide cleanly. */
  onAttached?: () => void;
  onComplete: () => void;
  /** Desk card element used to measure live landing target (or fallback start). */
  originRef: RefObject<HTMLElement | null>;
  /** Canvas scale at takeoff/landing so the flying plane matches the desk 1:1. */
  scale: number;
  /** Initial screen center captured right before takeoff begins. */
  startPoint: ScreenPoint;
  /** True when WebGPU desk lighting is active (uses the shared 3D GPU mesh). */
  useGpu: boolean;
}

const PERSPECTIVE = 1000;
const MAX_FLIGHT_DPR = 2;
const RAD_TO_DEG = 180 / Math.PI;
const IDENTITY_LINEAR = { a: 1, b: 0, c: 0, d: 1 } as const;
const NO_SHADOWS: readonly LocalShadowProxy[] = [];

const measureElementCenter = (
  el: HTMLElement | null,
  fallback: ScreenPoint
): ScreenPoint => {
  if (!el) {
    return fallback;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return fallback;
  }
  return {
    x: rect.left + rect.width * 0.5,
    y: rect.top + rect.height * 0.5,
  };
};

/**
 * Full-viewport fixed portal (`z-[60]`, `pointer-events-none`) that flies the
 * real 3D folded Basic Dart paper airplane across the entire screen during
 * takeoff (grand counter-clockwise climbing spiral into Moss World's clouds)
 * and landing (graceful banked final approach & flare back onto the desk).
 */
export const PlaneFlightOverlay = ({
  initialPose = HOVER_LOCAL_POSE,
  mode,
  onAttached,
  onComplete,
  originRef,
  scale,
  startPoint,
  useGpu,
}: PlaneFlightOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const domPlaneRef = useRef<HTMLDivElement | null>(null);
  const domShadowRef = useRef<HTMLDivElement | null>(null);
  const onAttachedRef = useRef(onAttached);
  onAttachedRef.current = onAttached;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const startMs = performance.now();
    const durationMs =
      mode === "takeoff"
        ? PLANE_TAKEOFF_DURATION_MS
        : PLANE_LANDING_DURATION_MS;
    const abort = new AbortController();

    let surface: PaperPlaneSurface | null = null;
    let rafId = 0;
    let finished = false;
    let notifiedAttached = false;
    let gpuFailed = !useGpu;

    const notifyAttached = () => {
      if (!notifiedAttached) {
        notifiedAttached = true;
        onAttachedRef.current?.();
      }
    };

    const applyDomFallback = (pose: FlightFramePose) => {
      const planeEl = domPlaneRef.current;
      const shadowEl = domShadowRef.current;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const dz = Math.max(PERSPECTIVE - pose.z, 80);
      const perspScale = (PERSPECTIVE / dz) * scale;
      const projX = vw * 0.5 + (pose.x - vw * 0.5) * (PERSPECTIVE / dz);
      const projY = vh * 0.5 + (pose.y - vh * 0.5) * (PERSPECTIVE / dz);

      if (planeEl) {
        planeEl.style.opacity = pose.opacity.toFixed(4);
        planeEl.style.transform =
          `translate3d(${(projX - PLANE_WIDTH * 0.5).toFixed(2)}px, ${(projY - PLANE_HEIGHT * 0.5).toFixed(2)}px, 0) ` +
          `perspective(${PERSPECTIVE}px) scale(${perspScale.toFixed(4)}) ` +
          `rotateZ(${(pose.yaw * RAD_TO_DEG).toFixed(2)}deg) ` +
          `rotateY(${(-pose.pitch * RAD_TO_DEG).toFixed(2)}deg) ` +
          `rotateX(${(pose.roll * RAD_TO_DEG).toFixed(2)}deg)`;
      }
      if (shadowEl) {
        const shadowOffset = Math.min(pose.z * 0.28, 70);
        shadowEl.style.opacity = (pose.shadowOpacity * 0.22).toFixed(4);
        shadowEl.style.transform =
          `translate3d(${(pose.x - PLANE_WIDTH * 0.5 - shadowOffset * 0.3).toFixed(2)}px, ${(pose.y - PLANE_HEIGHT * 0.5 + shadowOffset).toFixed(2)}px, 0) ` +
          `scale(${(scale * (1 + pose.z * 0.0012)).toFixed(4)}) ` +
          `rotateZ(${(pose.yaw * RAD_TO_DEG).toFixed(2)}deg)`;
      }
    };

    const drawFrame = (now: number) => {
      const elapsedMs = Math.max(0, now - startMs);
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      // During landing, re-measure the desk anchor live once visible so the
      // plane lands pixel-perfect on its resting slot even after resize/pan.
      const anchor =
        mode === "landing"
          ? measureElementCenter(originRef.current, startPoint)
          : startPoint;

      const pose =
        mode === "takeoff"
          ? sampleTakeoffFlight(
              elapsedMs,
              anchor,
              { height: vh, width: vw },
              initialPose
            )
          : sampleLandingFlight(elapsedMs, anchor, { height: vh, width: vw });

      if (surface && !gpuFailed) {
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_FLIGHT_DPR);
        const lamp = getLampPointer();
        const lampZ = getEffectiveLampHeight();
        const screenRig = getStudioRig();
        const localRig = projectStudioRigToLocal({
          height: vh,
          linear: IDENTITY_LINEAR,
          rectCenterX: vw * 0.5,
          rectCenterY: vh * 0.5,
          rig: screenRig,
          width: vw,
        });

        surface.render({
          bodyOpacity: pose.opacity,
          camera: { x: vw * 0.5, y: vh * 0.5, z: PERSPECTIVE },
          fadeShadowBorder: false,
          intensity: 1,
          light: { x: lamp.x, y: lamp.y, z: lampZ },
          pixelHeight: Math.round(vh * dpr),
          pixelWidth: Math.round(vw * dpr),
          planePos: { x: pose.x, y: pose.y, z: pose.z },
          rig: localRig,
          rotation: buildPlaneMatrix(pose.yaw, pose.pitch, pose.roll),
          scale,
          shadowMargin: 0,
          shadowOpacity: pose.shadowOpacity,
          shadows: NO_SHADOWS,
          viewport: { height: vh, width: vw, x: 0, y: 0 },
        });
        // Keep DOM fallback hidden once GPU renders.
        if (domPlaneRef.current) {
          domPlaneRef.current.style.opacity = "0";
        }
        if (domShadowRef.current) {
          domShadowRef.current.style.opacity = "0";
        }
        notifyAttached();
      } else if (gpuFailed) {
        applyDomFallback(pose);
        notifyAttached();
      }

      if (elapsedMs >= durationMs) {
        finished = true;
        onCompleteRef.current();
        return;
      }
      rafId = requestAnimationFrame(drawFrame);
    };

    if (useGpu && canvasRef.current) {
      const targetCanvas = canvasRef.current;
      import("@/components/lighting/plane-renderer")
        .then(({ attachPaperPlane }) =>
          attachPaperPlane(targetCanvas, abort.signal)
        )
        .then((attached) => {
          if (abort.signal.aborted || finished) {
            attached.destroy();
            return;
          }
          surface = attached;
          cancelAnimationFrame(rafId);
          drawFrame(performance.now());
        })
        .catch(() => {
          gpuFailed = true;
        });
    }

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      abort.abort();
      cancelAnimationFrame(rafId);
      surface?.destroy();
    };
  }, [initialPose, mode, originRef, scale, startPoint, useGpu]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
      data-plane-flight-overlay={mode}
    >
      {useGpu ? (
        <canvas
          className="block h-full w-full"
          data-glass-skip=""
          ref={canvasRef}
        />
      ) : null}

      {/* DOM 3D fallback (active without WebGPU, or briefly while GPU attaches). */}
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={domShadowRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <polygon
            fill="#1b2236"
            points="274,62 19,8 2,11 10,62 2,113 19,116"
            style={{ filter: "blur(7px)" }}
          />
        </svg>
      </div>
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={domPlaneRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <polygon
            fill="#f7f4ec"
            points="274,62 19,8 2,11 10,62"
            stroke="#c6bfb1"
            strokeWidth="0.7"
          />
          <polygon
            fill="#efebe1"
            points="274,62 10,62 2,113 19,116"
            stroke="#c6bfb1"
            strokeWidth="0.7"
          />
          <polygon
            fill="#faf8f1"
            points="274,62 19,8 94,61"
            stroke="#cfc8ba"
            strokeWidth="0.55"
          />
          <polygon
            fill="#f3efe5"
            points="274,62 94,63 19,116"
            stroke="#cfc8ba"
            strokeWidth="0.55"
          />
          <image
            height="36.4"
            href={sideProjectsInkUrl}
            opacity="0.92"
            transform="translate(124 41.5) rotate(9.5) translate(-52 -18.2)"
            width="104"
          />
        </svg>
      </div>
    </div>,
    document.body
  );
};
