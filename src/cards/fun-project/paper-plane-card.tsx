import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import {
  lazy,
  type PointerEvent,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import { wakeLamp } from "@/components/lighting/desk-lamp";
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import type { PlaneInteractionState } from "@/components/lighting/lit-plane";
import { deskLampAtom, paperPlaneVariantAtom } from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import { SPRING_PRESETS } from "@/lib/animation";
import {
  type PaperPlaneVariant,
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import {
  getPressedPlanePose,
  type LocalPlanePose,
  PLANE_LANDING_DELAY_MS,
  REST_LOCAL_POSE,
  type ScreenPoint,
} from "@/lib/plane-flight";
import { tw } from "@/lib/utils";
import type { PlaneFlightMode } from "./plane-flight-overlay";

// Loaded only when the desk lamp is switched on, outside the first view's JS.
const LitPaperPlane = lazy(() =>
  import("@/components/lighting/lit-plane").then((module) => ({
    default: module.LitPaperPlane,
  }))
);

// Loaded lazily on hover/click so full-viewport flight stays out of initial JS.
const loadPlaneFlightOverlay = () =>
  import("./plane-flight-overlay").then((module) => ({
    default: module.PlaneFlightOverlay,
  }));
const PlaneFlightOverlay = lazy(loadPlaneFlightOverlay);

interface PaperPlaneCardProps {
  /** Current canvas zoom scale so full-viewport flight matches the desk 1:1. */
  canvasScale?: number;
  /** Incremented by FunProjectGroup each time the user clicks to take off. */
  launchTick?: number;
  onMeasure?: (height: number) => void;
  onWarmProjects?: () => void;
  /** Optional responsive card size (narrows cleanly on compact phone screens). */
  size?: { height?: number; width?: number };
}

interface ActiveFlight {
  id: number;
  initialPose: LocalPlanePose;
  mode: PlaneFlightMode;
  startPoint: ScreenPoint;
}

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Resting nudge (card px) applied to the whole plane. Positive x is right,
// positive y is down. Tuned so the plane sits in the open space between the
// "Make designs happen" card and the right edge of the desk.
const PLANE_NUDGE_X = 67;
const PLANE_NUDGE_Y = 78;

// Exact plan-view fallback polygons in local (416 × 232, cy = 116) card px.
const FALLBACK_SHAPES: Record<
  PaperPlaneVariant,
  {
    creasePath: string;
    gridAngleDeg: number;
    ink: {
      angleDeg: number;
      cx: number;
      cy: number;
      height: number;
      width: number;
    };
    keel: string;
    lowerWingBase: string;
    lowerWingTop: string;
    noseX: number;
    silhouette: string;
    tailX: number;
    upperWingBase: string;
    upperWingTop: string;
  }
> = {
  arrowhead: {
    creasePath: "M212 68 L232 114.5 L322 116 L232 117.5 L212 164",
    gridAngleDeg: 19.5,
    ink: { angleDeg: 16.5, cx: 164, cy: 77, height: 33.6, width: 96 },
    keel: "322,116 115,114.5 115,117.5",
    lowerWingBase: "322,116 115,117.5 94,191 142,209.5",
    lowerWingTop: "322,116 232,117.5 212,164",
    noseX: 322,
    silhouette: "322,116 142,22.5 94,41 115,116 94,191 142,209.5",
    tailX: 115,
    upperWingBase: "322,116 142,22.5 94,41 115,114.5",
    upperWingTop: "322,116 212,68 232,114.5",
  },
  "basic-dart": {
    creasePath: "M35 37 L145 114.5 L410 116 L145 117.5 L35 195",
    gridAngleDeg: 11.25,
    ink: { angleDeg: 16.5, cx: 164, cy: 77, height: 33.6, width: 96 },
    keel: "410,116 18,113.7 18,118.3",
    lowerWingBase: "410,116 18,118.3 6,190 35,195",
    lowerWingTop: "410,116 145,117.5 35,195",
    noseX: 410,
    silhouette: "410,116 35,37 6,42 18,116 6,190 35,195",
    tailX: 18,
    upperWingBase: "410,116 35,37 6,42 18,113.7",
    upperWingTop: "410,116 35,37 145,114.5",
  },
};

export const PaperPlaneCard = ({
  canvasScale = 1,
  launchTick = 0,
  onMeasure,
  onWarmProjects,
  size,
}: PaperPlaneCardProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const overlayRootRef = useRef<HTMLDivElement>(null);
  const isLampOn = useAtomValue(deskLampAtom);
  const variant = useAtomValue(paperPlaneVariantAtom);
  const shape = FALLBACK_SHAPES[variant];
  const { mossWorldOpen, mossWorldPhase } = useCanvasSession();
  const [isLitReady, setLitReady] = useState(false);
  const isLit = isLampOn && isLitReady;

  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  // Stays true from takeoff frame 0 until the landing flight touches down on
  // the desk — prevents the resting plane from ever flashing back mid-ascent.
  const [away, setAway] = useState(false);
  const [flight, setFlight] = useState<ActiveFlight | null>(null);
  const [wakeSignal, setWakeSignal] = useState(0);

  const interactionRef = useRef<PlaneInteractionState>({
    away: false,
    hovered: false,
    livePose: REST_LOCAL_POSE,
    pressedPose: null,
    takeoffPose: null,
  });
  const lastLaunchTickRef = useRef(launchTick);
  const flightCounterRef = useRef(0);
  const lastStartPointRef = useRef<ScreenPoint>({ x: 872, y: 674 });
  const landingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handoffSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const landingScheduledRef = useRef<boolean>(false);
  const awaitingDeskHandoffRef = useRef<boolean>(false);

  const id = useId();
  const upperGridId = `${id}-upper-grid`;
  const lowerGridId = `${id}-lower-grid`;
  const upperClipId = `${id}-upper-clip`;
  const lowerClipId = `${id}-lower-clip`;
  const upperTopClipId = `${id}-upper-top-clip`;
  const upperBaseFillId = `${id}-upper-base`;
  const upperTopFillId = `${id}-upper-top`;
  const lowerBaseFillId = `${id}-lower-base`;
  const lowerTopFillId = `${id}-lower-top`;
  const shadowBlurId = `${id}-shadow-blur`;

  const wake = useCallback(() => {
    setWakeSignal((count) => count + 1);
  }, []);

  const clearLandingTimer = useCallback(() => {
    if (landingTimerRef.current !== null) {
      clearTimeout(landingTimerRef.current);
      landingTimerRef.current = null;
    }
  }, []);

  const clearHandoffSafetyTimer = useCallback(() => {
    if (handoffSafetyTimerRef.current !== null) {
      clearTimeout(handoffSafetyTimerRef.current);
      handoffSafetyTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearLandingTimer();
      clearHandoffSafetyTimer();
    },
    [clearHandoffSafetyTimer, clearLandingTimer]
  );

  const finalizeLandingHandoff = useCallback(() => {
    if (!awaitingDeskHandoffRef.current) {
      return;
    }
    awaitingDeskHandoffRef.current = false;
    clearHandoffSafetyTimer();
    if (overlayRootRef.current) {
      overlayRootRef.current.style.display = "none";
    }
    setFlight((current) => (current?.mode === "landing" ? null : current));
  }, [clearHandoffSafetyTimer]);

  const handleLitReady = useCallback(() => {
    setLitReady(true);
  }, []);

  const handleLitSettledOnDesk = useCallback(() => {
    finalizeLandingHandoff();
  }, [finalizeLandingHandoff]);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

  useEffect(() => {
    if (ref.current) {
      onMeasure?.(ref.current.offsetHeight);
    }
  }, [onMeasure]);

  // Clear pressed state on global release / cancel / blur.
  useEffect(() => {
    if (!pressed) {
      return;
    }
    const clear = () => {
      interactionRef.current.pressedPose = null;
      setPressed(false);
      wake();
    };
    window.addEventListener("pointerup", clear, { passive: true });
    window.addEventListener("pointercancel", clear, { passive: true });
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
      window.removeEventListener("blur", clear);
    };
  }, [pressed, wake]);

  // Launch the full-viewport 3D takeoff spiral when FunProjectGroup fires launchTick.
  useEffect(() => {
    if (launchTick === lastLaunchTickRef.current) {
      return;
    }
    lastLaunchTickRef.current = launchTick;
    if (prefersReducedMotion()) {
      return;
    }
    clearLandingTimer();
    clearHandoffSafetyTimer();
    awaitingDeskHandoffRef.current = false;
    landingScheduledRef.current = false;

    const el = planeRef.current ?? ref.current;
    const rect = el?.getBoundingClientRect();
    const startPoint: ScreenPoint =
      rect && rect.width > 1
        ? {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
          }
        : lastStartPointRef.current;
    lastStartPointRef.current = startPoint;

    const initialPose = interactionRef.current.livePose;
    interactionRef.current.takeoffPose = initialPose;
    interactionRef.current.hovered = false;
    interactionRef.current.pressedPose = null;
    setPressed(false);

    flightCounterRef.current += 1;
    setFlight({
      id: flightCounterRef.current,
      initialPose,
      mode: "takeoff",
      startPoint,
    });
  }, [clearHandoffSafetyTimer, clearLandingTimer, launchTick]);

  // Schedule the graceful descending landing approach once Moss World begins
  // its Descent (`mossWorldPhase === "exiting"`).
  useEffect(() => {
    if (mossWorldPhase === "exiting" && away && !landingScheduledRef.current) {
      if (prefersReducedMotion()) {
        interactionRef.current.away = false;
        setAway(false);
        setFlight(null);
        wake();
        return;
      }
      landingScheduledRef.current = true;
      clearLandingTimer();
      landingTimerRef.current = setTimeout(() => {
        landingTimerRef.current = null;
        flightCounterRef.current += 1;
        setFlight({
          id: flightCounterRef.current,
          initialPose: REST_LOCAL_POSE,
          mode: "landing",
          startPoint: lastStartPointRef.current,
        });
      }, PLANE_LANDING_DELAY_MS);
      return;
    }

    // Safety net: if Moss World closed without going through "exiting" (e.g.
    // reduced motion or instant unmount) and no landing is queued/running,
    // restore the desk plane cleanly so it can never stay hidden.
    if (
      !mossWorldOpen &&
      mossWorldPhase === null &&
      away &&
      flight === null &&
      !landingScheduledRef.current
    ) {
      interactionRef.current.away = false;
      setAway(false);
      wake();
    }
  }, [away, clearLandingTimer, flight, mossWorldOpen, mossWorldPhase, wake]);

  const handleFlightAttached = useCallback(() => {
    if (!interactionRef.current.away) {
      interactionRef.current.away = true;
      interactionRef.current.takeoffPose = null;
      setHovered(false);
      setAway(true);
      wake();
    }
  }, [wake]);

  const handleFlightComplete = useCallback(() => {
    setFlight((current) => {
      if (!current) {
        return null;
      }
      if (current.mode === "landing") {
        landingScheduledRef.current = false;
        interactionRef.current.away = false;
        setAway(false);
        wakeLamp();
        wake();
        if (isLit) {
          // Hold the overlay's final resting frame until `LitPaperPlane`
          // submits its visible `!away` WebGPU frame, then hide & unmount
          // inside that exact composite frame so zero frames flicker!
          awaitingDeskHandoffRef.current = true;
          clearHandoffSafetyTimer();
          handoffSafetyTimerRef.current = setTimeout(
            finalizeLandingHandoff,
            120
          );
          return current;
        }
        return null;
      }
      // On takeoff completion, keep `away = true` until Moss World descends
      // and the landing flight brings the plane back to the desk!
      return null;
    });
  }, [clearHandoffSafetyTimer, finalizeLandingHandoff, isLit, wake]);

  const handlePointerEnter = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      onWarmProjects?.();
      loadPlaneFlightOverlay().catch(() => undefined);
      if (event.pointerType === "touch" || away || flight !== null) {
        return;
      }
      interactionRef.current.hovered = true;
      setHovered(true);
      wake();
    },
    [away, flight, onWarmProjects, wake]
  );

  const handlePointerLeave = useCallback(() => {
    interactionRef.current.hovered = false;
    interactionRef.current.pressedPose = null;
    setHovered(false);
    setPressed(false);
    wake();
  }, [wake]);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || away || flight !== null) {
        return;
      }
      const interaction = interactionRef.current;
      interaction.pressedPose ??= getPressedPlanePose(interaction.livePose);
      setPressed(true);
      wake();
    },
    [away, flight, wake]
  );

  const domElevated = hovered && !away;

  const domBodyAnimate = (() => {
    if (isLit || away) {
      return {
        opacity: 0,
        rotateX: 22,
        rotateY: 0,
        rotateZ: 0,
        scale: 1,
        x: 0,
        y: 0,
      };
    }
    if (domElevated) {
      return {
        opacity: 1,
        rotateX: -6,
        rotateY: pressed ? -19 : -22,
        rotateZ: -4,
        scale: 1.07,
        x: pressed ? 5 : 10,
        y: pressed ? -22 : -26,
      };
    }
    if (pressed) {
      return {
        opacity: 1,
        rotateX: -2,
        rotateY: -5,
        rotateZ: 0.5,
        scale: 0.99,
        x: -4,
        y: -2,
      };
    }
    return {
      opacity: 1,
      rotateX: 22,
      rotateY: 0,
      rotateZ: 0,
      scale: 1,
      x: 0,
      y: 0,
    };
  })();

  const domShadowAnimate = (() => {
    if (isLit || away) {
      return { opacity: 0, scale: 1, x: 0, y: 0 };
    }
    if (domElevated) {
      return { opacity: 0.13, scale: 1.03, x: -6, y: 20 };
    }
    if (pressed) {
      return { opacity: 0.21, scale: 0.99, x: 0, y: 6 };
    }
    return { opacity: 0.19, scale: 1, x: 0, y: 9 };
  })();

  const fitScale =
    size?.width && size.width < PLANE_WIDTH ? size.width / PLANE_WIDTH : 1;
  const outerW = Math.round(PLANE_WIDTH * fitScale);
  const outerH = Math.round(PLANE_HEIGHT * fitScale);

  return (
    <div
      className="relative"
      ref={ref}
      style={{
        height: outerH,
        transform: `translate(${PLANE_NUDGE_X}px, ${PLANE_NUDGE_Y}px)`,
        width: outerW,
      }}
    >
      <div
        className="origin-top-left"
        style={{
          height: PLANE_HEIGHT,
          transform: fitScale === 1 ? undefined : `scale(${fitScale})`,
          width: PLANE_WIDTH,
        }}
      >
        <div
          className="relative origin-center"
          data-paper-plane=""
          onPointerDown={handlePointerDown}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          ref={planeRef}
          style={{
            height: PLANE_HEIGHT,
            perspective: 1000,
            transform: `rotate(${PLANE_REST_ROTATE_DEG}deg)`,
            width: PLANE_WIDTH,
          }}
        >
          {/* Expanded hover cushion while levitating so chasing the rising nose
            with the cursor never accidentally triggers pointerleave jitter. */}
          {hovered && !away ? (
            <div
              aria-hidden="true"
              className="absolute -inset-x-5 -top-10 -bottom-3"
            />
          ) : null}
          {/* Separate DOM desk shadow (hidden once WebGPU LitPaperPlane is live
            or while flying away): clearly drops below the tilted plane on hover. */}
          <motion.svg
            animate={domShadowAnimate}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-visible"
            height={PLANE_HEIGHT}
            initial={false}
            transition={SPRING_PRESETS.quick}
            viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
            width={PLANE_WIDTH}
          >
            <defs>
              <filter
                height="190%"
                id={shadowBlurId}
                width="190%"
                x="-45%"
                y="-45%"
              >
                <feGaussianBlur stdDeviation={domElevated ? 7.5 : 4.5} />
              </filter>
            </defs>
            <polygon
              fill="#1b2236"
              filter={`url(#${shadowBlurId})`}
              points={shape.silhouette}
            />
          </motion.svg>

          {/* DOM folded-paper fallback SVG (hidden once WebGPU is live or while away). */}
          <motion.svg
            animate={domBodyAnimate}
            aria-hidden="true"
            className={tw(
              "relative block overflow-visible",
              (isLit || away) && "pointer-events-none"
            )}
            height={PLANE_HEIGHT}
            initial={false}
            transition={SPRING_PRESETS.quick}
            viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
            width={PLANE_WIDTH}
          >
            <defs>
              <pattern
                height="8.5"
                id={upperGridId}
                patternTransform={`translate(${shape.noseX} 116) rotate(${shape.gridAngleDeg})`}
                patternUnits="userSpaceOnUse"
                width="8.5"
              >
                <path
                  d="M8.5 0H0V8.5"
                  fill="none"
                  stroke="#5c94d4"
                  strokeOpacity="0.25"
                  strokeWidth="0.6"
                />
              </pattern>
              <pattern
                height="8.5"
                id={lowerGridId}
                patternTransform={`translate(${shape.noseX} 116) rotate(${-shape.gridAngleDeg})`}
                patternUnits="userSpaceOnUse"
                width="8.5"
              >
                <path
                  d="M8.5 0H0V8.5"
                  fill="none"
                  stroke="#5c94d4"
                  strokeOpacity="0.25"
                  strokeWidth="0.6"
                />
              </pattern>

              <clipPath id={upperClipId}>
                <polygon points={shape.upperWingBase} />
              </clipPath>
              <clipPath id={lowerClipId}>
                <polygon points={shape.lowerWingBase} />
              </clipPath>
              <clipPath id={upperTopClipId}>
                <polygon points={shape.upperWingBase} />
              </clipPath>

              <linearGradient
                id={upperBaseFillId}
                x1="0%"
                x2="80%"
                y1="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#fdfdfc" />
                <stop offset="100%" stopColor="#f5f6f7" />
              </linearGradient>
              <linearGradient
                id={upperTopFillId}
                x1="0%"
                x2="80%"
                y1="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#f8f9fa" />
              </linearGradient>
              <linearGradient
                id={lowerBaseFillId}
                x1="0%"
                x2="80%"
                y1="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#f6f7f8" />
                <stop offset="100%" stopColor="#edeff2" />
              </linearGradient>
              <linearGradient
                id={lowerTopFillId}
                x1="0%"
                x2="80%"
                y1="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#fafbfc" />
                <stop offset="100%" stopColor="#f2f3f5" />
              </linearGradient>
            </defs>

            {/* Wing base panels */}
            <polygon
              fill={`url(#${upperBaseFillId})`}
              points={shape.upperWingBase}
            />
            <polygon
              fill={`url(#${lowerBaseFillId})`}
              points={shape.lowerWingBase}
            />
            <rect
              clipPath={`url(#${upperClipId})`}
              fill={`url(#${upperGridId})`}
              height={PLANE_HEIGHT}
              width={PLANE_WIDTH}
            />
            <rect
              clipPath={`url(#${lowerClipId})`}
              fill={`url(#${lowerGridId})`}
              height={PLANE_HEIGHT}
              width={PLANE_WIDTH}
            />

            {/* Folded upper wing flaps */}
            <polygon
              fill={`url(#${upperTopFillId})`}
              points={shape.upperWingTop}
            />
            <polygon
              fill={`url(#${lowerTopFillId})`}
              points={shape.lowerWingTop}
            />
            <polygon
              fill={`url(#${upperGridId})`}
              points={shape.upperWingTop}
            />
            <polygon
              fill={`url(#${lowerGridId})`}
              points={shape.lowerWingTop}
            />

            {/* Subtle red notebook margin rule */}
            <line
              clipPath={`url(#${upperClipId})`}
              stroke="#d6766e"
              strokeOpacity="0.28"
              strokeWidth="0.65"
              x1="44"
              x2="34"
              y1="20"
              y2="78"
            />

            {/* Ricky's handwritten `Side projects` on the upper wing */}
            <g clipPath={`url(#${upperTopClipId})`}>
              <image
                height={shape.ink.height}
                href={sideProjectsInkUrl}
                opacity="0.92"
                transform={`translate(${shape.ink.cx} ${shape.ink.cy}) rotate(${shape.ink.angleDeg}) translate(${-shape.ink.width * 0.5} ${-shape.ink.height * 0.5})`}
                width={shape.ink.width}
              />
            </g>

            {/* Central keel groove & crisp paper edges */}
            <polygon fill="#e6e8ec" points={shape.keel} />
            <polygon
              fill="none"
              points={shape.silhouette}
              stroke="#cfd3da"
              strokeLinejoin="round"
              strokeWidth="0.7"
            />
            <path
              d={shape.creasePath}
              fill="none"
              stroke="#d4d8df"
              strokeLinejoin="round"
              strokeWidth="0.6"
            />
            <line
              stroke="#b6bcc6"
              strokeOpacity="0.45"
              strokeWidth="0.6"
              x1={shape.tailX}
              x2={shape.noseX}
              y1="116"
              y2="116"
            />
          </motion.svg>

          {isLampOn ? (
            <Suspense fallback={<HoldFirstView />}>
              <LitPaperPlane
                interactionRef={interactionRef}
                onReady={handleLitReady}
                onSettledOnDesk={handleLitSettledOnDesk}
                variant={variant}
                wakeSignal={wakeSignal}
              />
            </Suspense>
          ) : null}

          {flight === null ? null : (
            <Suspense fallback={null}>
              <PlaneFlightOverlay
                initialPose={flight.initialPose}
                key={flight.id}
                mode={flight.mode}
                onAttached={handleFlightAttached}
                onComplete={handleFlightComplete}
                originRef={planeRef}
                overlayRootRef={overlayRootRef}
                scale={canvasScale * fitScale}
                startPoint={flight.startPoint}
                useGpu={isLampOn}
                variant={variant}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};

PaperPlaneCard.displayName = "PaperPlaneCard";
