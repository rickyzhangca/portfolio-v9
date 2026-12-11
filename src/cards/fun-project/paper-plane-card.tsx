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
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import type { PlaneInteractionState } from "@/components/lighting/lit-plane";
import { deskLampAtom } from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import { SPRING_PRESETS } from "@/lib/animation";
import {
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import {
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

// Exact Fold'N Fly #1 Basic Dart plan polygons in local (276 × 124) card px,
// matching BASIC_DART_MESH from `src/lib/origami-plane.ts`.
const DART_SVG = {
  keel: "274,62 10,59.7 10,64.3",
  lowerWingBase: "274,62 10,64.3 1.9,112.6 19.1,115.9",
  lowerWingTop: "274,62 94,63.5 19.2,115.9",
  silhouette: "274,62 19.1,8.1 1.9,11.4 10,62 1.9,112.6 19.1,115.9",
  upperWingBase: "274,62 19.1,8.1 1.9,11.4 10,59.7",
  upperWingTop: "274,62 19.2,8.1 94,60.5",
} as const;

export const PaperPlaneCard = ({
  canvasScale = 1,
  launchTick = 0,
  onMeasure,
  onWarmProjects,
}: PaperPlaneCardProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const isLampOn = useAtomValue(deskLampAtom);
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
    pressed: false,
  });
  const lastLaunchTickRef = useRef(launchTick);
  const flightCounterRef = useRef(0);
  const lastStartPointRef = useRef<ScreenPoint>({ x: 720, y: 680 });
  const landingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const landingScheduledRef = useRef(false);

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

  useEffect(() => clearLandingTimer, [clearLandingTimer]);

  const handleLitReady = useCallback(() => {
    setLitReady(true);
  }, []);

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
      interactionRef.current.pressed = false;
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
    landingScheduledRef.current = false;

    const el = ref.current;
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
    interactionRef.current.hovered = false;
    interactionRef.current.pressed = false;
    setHovered(false);
    setPressed(false);

    flightCounterRef.current += 1;
    setFlight({
      id: flightCounterRef.current,
      initialPose,
      mode: "takeoff",
      startPoint,
    });
  }, [clearLandingTimer, launchTick]);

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
        wake();
      }
      // On takeoff completion, keep `away = true` until Moss World descends
      // and the landing flight brings the plane back to the desk!
      return null;
    });
  }, [wake]);

  const handlePointerEnter = useCallback(() => {
    onWarmProjects?.();
    loadPlaneFlightOverlay().catch(() => undefined);
    if (away || flight !== null) {
      return;
    }
    interactionRef.current.hovered = true;
    setHovered(true);
    wake();
  }, [away, flight, onWarmProjects, wake]);

  const handlePointerLeave = useCallback(() => {
    interactionRef.current.hovered = false;
    interactionRef.current.pressed = false;
    setHovered(false);
    setPressed(false);
    wake();
  }, [wake]);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || away || flight !== null) {
        return;
      }
      interactionRef.current.pressed = true;
      setPressed(true);
      wake();
    },
    [away, flight, wake]
  );

  const domElevated = hovered && !pressed && !away;

  const domBodyAnimate = (() => {
    if (isLit || away) {
      return {
        opacity: 0,
        rotateX: 0,
        rotateY: 0,
        rotateZ: 0,
        scale: 1,
        x: 0,
        y: 0,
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
    if (domElevated) {
      return {
        opacity: 1,
        rotateX: -6,
        rotateY: -22,
        rotateZ: -4,
        scale: 1.07,
        x: 10,
        y: -26,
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
    if (pressed) {
      return { opacity: 0.21, scale: 0.99, x: 0, y: 6 };
    }
    if (domElevated) {
      return { opacity: 0.13, scale: 1.03, x: -6, y: 20 };
    }
    return { opacity: 0.19, scale: 1, x: 0, y: 9 };
  })();

  return (
    <div
      className="relative"
      data-paper-plane=""
      onPointerDown={handlePointerDown}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      ref={ref}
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
          points={DART_SVG.silhouette}
        />
      </motion.svg>

      {/* DOM Fold'N Fly Basic Dart fallback SVG (hidden once WebGPU is live
          or while away on flight). Clean lower wing + Ricky's handwriting on upper wing. */}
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
            height="6.5"
            id={upperGridId}
            patternTransform="translate(274 62) rotate(11.25)"
            patternUnits="userSpaceOnUse"
            width="6.5"
          >
            <path
              d="M6.5 0H0V6.5"
              fill="none"
              stroke="#6898ca"
              strokeOpacity="0.28"
              strokeWidth="0.55"
            />
          </pattern>
          <pattern
            height="6.5"
            id={lowerGridId}
            patternTransform="translate(274 62) rotate(-11.25)"
            patternUnits="userSpaceOnUse"
            width="6.5"
          >
            <path
              d="M6.5 0H0V6.5"
              fill="none"
              stroke="#6898ca"
              strokeOpacity="0.28"
              strokeWidth="0.55"
            />
          </pattern>

          <clipPath id={upperClipId}>
            <polygon points={DART_SVG.upperWingBase} />
          </clipPath>
          <clipPath id={lowerClipId}>
            <polygon points={DART_SVG.lowerWingBase} />
          </clipPath>
          <clipPath id={upperTopClipId}>
            <polygon points={DART_SVG.upperWingTop} />
          </clipPath>

          <linearGradient
            id={upperBaseFillId}
            x1="0%"
            x2="80%"
            y1="0%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#f5f2e9" />
            <stop offset="100%" stopColor="#eae5d8" />
          </linearGradient>
          <linearGradient
            id={upperTopFillId}
            x1="0%"
            x2="80%"
            y1="0%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#fdfcf7" />
            <stop offset="100%" stopColor="#f6f3ea" />
          </linearGradient>
          <linearGradient
            id={lowerBaseFillId}
            x1="0%"
            x2="80%"
            y1="0%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#ece7db" />
            <stop offset="100%" stopColor="#e2ddd0" />
          </linearGradient>
          <linearGradient
            id={lowerTopFillId}
            x1="0%"
            x2="80%"
            y1="0%"
            y2="100%"
          >
            <stop offset="0%" stopColor="#f5f2e9" />
            <stop offset="100%" stopColor="#ede8dc" />
          </linearGradient>
        </defs>

        {/* Rear single-layer wing base panels (clipped wingtips + swept trailing edge) */}
        <polygon
          fill={`url(#${upperBaseFillId})`}
          points={DART_SVG.upperWingBase}
        />
        <polygon
          fill={`url(#${lowerBaseFillId})`}
          points={DART_SVG.lowerWingBase}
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

        {/* Iconic Step-3 top dart flaps sitting over the front 68% of each wing */}
        <polygon
          fill={`url(#${upperTopFillId})`}
          points={DART_SVG.upperWingTop}
        />
        <polygon
          fill={`url(#${lowerTopFillId})`}
          points={DART_SVG.lowerWingTop}
        />
        <polygon fill={`url(#${upperGridId})`} points={DART_SVG.upperWingTop} />
        <polygon fill={`url(#${lowerGridId})`} points={DART_SVG.lowerWingTop} />

        {/* Subtle red notebook margin rule */}
        <line
          clipPath={`url(#${upperTopClipId})`}
          stroke="#d6766e"
          strokeOpacity="0.28"
          strokeWidth="0.65"
          x1="44"
          x2="34"
          y1="14"
          y2="60"
        />

        {/* Ricky's handwritten `Side projects` on the upper wing top flap */}
        <g clipPath={`url(#${upperTopClipId})`}>
          <image
            height="34.3"
            href={sideProjectsInkUrl}
            opacity="0.92"
            transform="translate(118 42.5) rotate(9.8) translate(-49 -17.15)"
            width="98"
          />
        </g>

        {/* Central keel groove & crisp paper edges */}
        <polygon fill="#dbd5c8" points={DART_SVG.keel} />
        <polygon
          fill="none"
          points={DART_SVG.silhouette}
          stroke="#c6bfb1"
          strokeLinejoin="round"
          strokeWidth="0.7"
        />
        <path
          d="M19.2 8.1 L94 60.5 L274 62 L94 63.5 L19.2 115.9"
          fill="none"
          stroke="#bfb8a9"
          strokeLinejoin="round"
          strokeWidth="0.6"
        />
        <line
          stroke="#989081"
          strokeOpacity="0.45"
          strokeWidth="0.6"
          x1="10"
          x2="274"
          y1="62"
          y2="62"
        />
      </motion.svg>

      {isLampOn ? (
        <Suspense fallback={<HoldFirstView />}>
          <LitPaperPlane
            interactionRef={interactionRef}
            onReady={handleLitReady}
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
            originRef={ref}
            scale={canvasScale}
            startPoint={flight.startPoint}
            useGpu={isLampOn}
          />
        </Suspense>
      )}
    </div>
  );
};

PaperPlaneCard.displayName = "PaperPlaneCard";
