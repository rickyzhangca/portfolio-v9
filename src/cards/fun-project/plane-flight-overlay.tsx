import { type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import {
  getEffectiveLampHeight,
  getLampIntensity,
  getLampPointer,
  getNocturneMix,
  getStudioRig,
} from "@/components/lighting/desk-lamp";
import type { LocalShadowProxy } from "@/components/lighting/desk-proxies";
import { projectStudioRigToLocal } from "@/components/lighting/lighting-rig";
import {
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
  PLANE_SHADOW_MARGIN,
} from "@/components/lighting/lit-plane";
import type { PaperPlaneSurface } from "@/components/lighting/plane-renderer";
import {
  type PaperPlaneVariant,
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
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

const MAX_FLIGHT_DPR = 2;
const RAD_TO_DEG = 180 / Math.PI;
const REST_YAW_RAD = (PLANE_REST_ROTATE_DEG * Math.PI) / 180;
const REST_COS = Math.cos(REST_YAW_RAD);
const REST_SIN = Math.sin(REST_YAW_RAD);
const IDENTITY_LINEAR = { a: 1, b: 0, c: 0, d: 1 } as const;
const NO_SHADOWS: readonly LocalShadowProxy[] = [];

const DOM_FALLBACK_SHAPES: Record<
  PaperPlaneVariant,
  {
    lowerBase: string;
    lowerTop: string;
    silhouette: string;
    upperBase: string;
    upperTop: string;
  }
> = {
  arrowhead: {
    lowerBase: "322,116 115,117.5 94,191 142,209.5",
    lowerTop: "322,116 232,117.5 212,164",
    silhouette: "322,116 142,22.5 94,41 115,116 94,191 142,209.5",
    upperBase: "322,116 142,22.5 94,41 115,114.5",
    upperTop: "322,116 212,68 232,114.5",
  },
  "basic-dart": {
    lowerBase: "410,116 18,118.3 6,190 35,195",
    lowerTop: "410,116 145,117.5 35,195",
    silhouette: "410,116 35,37 6,42 18,116 6,190 35,195",
    upperBase: "410,116 35,37 6,42 18,113.7",
    upperTop: "410,116 35,37 145,114.5",
  },
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smoothstep01 = (value: number): number => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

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
 * real 3D folded origami paper airplane across the entire screen during
 * takeoff (grand counter-clockwise climbing spiral into Moss World's clouds)
 * and landing (graceful banked final approach & flare back onto the desk).
 */
export const PlaneFlightOverlay = ({
  initialPose = HOVER_LOCAL_POSE,
  mode,
  onAttached,
  onComplete,
  originRef,
  overlayRootRef,
  scale,
  startPoint,
  useGpu,
  variant,
}: PlaneFlightOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const domPlaneRef = useRef<HTMLDivElement | null>(null);
  const domShadowRef = useRef<HTMLDivElement | null>(null);
  const onAttachedRef = useRef(onAttached);
  onAttachedRef.current = onAttached;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    let startMs: number | null = null;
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
      const dz = Math.max(PLANE_PERSPECTIVE - pose.z, 80);
      const perspScale = (PLANE_PERSPECTIVE / dz) * scale;
      const projX = vw * 0.5 + (pose.x - vw * 0.5) * (PLANE_PERSPECTIVE / dz);
      const projY = vh * 0.5 + (pose.y - vh * 0.5) * (PLANE_PERSPECTIVE / dz);

      if (planeEl) {
        planeEl.style.opacity = pose.opacity.toFixed(4);
        planeEl.style.transform =
          `translate3d(${(projX - PLANE_WIDTH * 0.5).toFixed(2)}px, ${(projY - PLANE_HEIGHT * 0.5).toFixed(2)}px, 0) ` +
          `perspective(${PLANE_PERSPECTIVE}px) scale(${perspScale.toFixed(4)}) ` +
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
      if (!(surface || gpuFailed)) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      startMs ??= now;
      const elapsedMs = Math.min(durationMs, Math.max(0, now - startMs));
      const rawT = durationMs > 0 ? elapsedMs / durationMs : 1;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      // During landing, re-measure the desk plane element live once visible so
      // the plane touches down on its exact resting center even after resize/pan.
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
              initialPose,
              scale
            )
          : sampleLandingFlight(elapsedMs, anchor, { height: vh, width: vw });

      if (surface && !gpuFailed) {
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_FLIGHT_DPR);
        const lamp = getLampPointer();
        const lampZ = getEffectiveLampHeight();
        const nocturne = getNocturneMix();
        const smoothNocturne = nocturne * nocturne * (3 - 2 * nocturne);
        const screenRig = getStudioRig();
        const litX = lamp.x + (screenRig.horizon.cx - lamp.x) * smoothNocturne;
        const litY = lamp.y + (screenRig.horizon.cy - lamp.y) * smoothNocturne;
        const localRig = projectStudioRigToLocal({
          height: vh,
          linear: IDENTITY_LINEAR,
          rectCenterX: vw * 0.5,
          rectCenterY: vh * 0.5,
          rig: screenRig,
          width: vw,
        });

        // Blend perspective eye seamlessly between the desk card's exact local
        // camera (`anchor + R(-14deg) * (0, EYE_OFFSET_Y) * scale`) and the
        // viewport center in the sky so raised-wing parallax matches 0.00px at
        // both takeoff (t = 0) and landing touchdown/settle (t >= 0.80).
        const deskBlend =
          mode === "takeoff"
            ? 1 - smoothstep01(rawT / 0.28)
            : smoothstep01((rawT - 0.45) / 0.35);
        const deskEyeX = anchor.x - REST_SIN * PLANE_EYE_OFFSET_Y * scale;
        const deskEyeY = anchor.y + REST_COS * PLANE_EYE_OFFSET_Y * scale;
        const deskEyeZ = PLANE_PERSPECTIVE * scale;
        const eyeX = vw * 0.5 + (deskEyeX - vw * 0.5) * deskBlend;
        const eyeY = vh * 0.5 + (deskEyeY - vh * 0.5) * deskBlend;
        const eyeZ =
          PLANE_PERSPECTIVE + (deskEyeZ - PLANE_PERSPECTIVE) * deskBlend;
        const deskShadowMargin = (PLANE_SHADOW_MARGIN - 52) * scale + 52;

        surface.render({
          bodyOpacity: pose.opacity,
          camera: { x: eyeX, y: eyeY, z: eyeZ },
          fadeShadowBorder: false,
          foldProgress: 1,
          intensity: getLampIntensity(),
          light: { x: litX, y: litY, z: lampZ },
          pixelHeight: Math.round(vh * dpr),
          pixelWidth: Math.round(vw * dpr),
          planePos: { x: pose.x, y: pose.y, z: pose.z },
          rig: localRig,
          rotation: buildPlaneMatrix(pose.yaw, pose.pitch, pose.roll),
          scale,
          shadowMargin: deskShadowMargin,
          shadowOpacity: pose.shadowOpacity,
          shadows: NO_SHADOWS,
          variant,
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
        if (!finished) {
          finished = true;
          onCompleteRef.current();
        }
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
  }, [initialPose, mode, originRef, scale, startPoint, useGpu, variant]);

  if (typeof document === "undefined") {
    return null;
  }

  const fallbackShape = DOM_FALLBACK_SHAPES[variant];

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
      data-plane-flight-overlay={mode}
      ref={overlayRootRef}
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
            points={fallbackShape.silhouette}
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
            fill="#fdfdfc"
            points={fallbackShape.upperBase}
            stroke="#cfd3da"
            strokeWidth="0.7"
          />
          <polygon
            fill="#f2f4f7"
            points={fallbackShape.lowerBase}
            stroke="#cfd3da"
            strokeWidth="0.7"
          />
          <polygon
            fill="#ffffff"
            points={fallbackShape.upperTop}
            stroke="#d4d8df"
            strokeWidth="0.55"
          />
          <polygon
            fill="#f7f8fa"
            points={fallbackShape.lowerTop}
            stroke="#d4d8df"
            strokeWidth="0.55"
          />
          <image
            height="33.6"
            href={sideProjectsInkUrl}
            opacity="0.92"
            transform="translate(164 77) rotate(16.5) translate(-48 -16.8)"
            width="96"
          />
        </svg>
      </div>
    </div>,
    document.body
  );
};
