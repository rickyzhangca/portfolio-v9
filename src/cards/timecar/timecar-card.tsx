import { useAtom } from "jotai";
import {
  type FocusEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { TimecarCardContent } from "@/cards/registry";
import { createCarGlow } from "@/components/lighting/car-glow";
import { warmTimeMachine } from "@/components/time-machine/load-time-machine";
import { deskLampAtom } from "@/context/atoms";
import { useCanvasSession } from "@/context/canvas-session";
import { AnalyticsEvents, track } from "@/lib/analytics";
import { tw } from "@/lib/utils";
import type { Trip } from "./flux-charge";
import { type FluxChargeType, loadFluxCharge } from "./load-flux-charge";
import { TimecarBody } from "./timecar-body";

const WIDTH = 248;
const HEIGHT = 117;
/** Without a time machine to open, the car comes back on its own. */
const RETURN_WITHOUT_TIME_MACHINE_MS = 1200;

interface TimecarCardProps {
  content: TimecarCardContent;
  /** True while another canvas item, overlay or reader sits over the desk. */
  obscured?: boolean;
}

/**
 * A toy time machine, seen from above and a little from its side. Resting
 * the pointer on it (or focusing it) charges it up; clicking it sends it off
 * in a flash on burning tyres and opens the time machine. It comes back as
 * the camera approaches the desk. A drag only moves it. Under the desk lamp
 * it is relit with WebGPU.
 */
export const TimecarCard = ({
  content,
  obscured = false,
}: TimecarCardProps) => {
  const { openTimeMachine, timeMachineReturning } = useCanvasSession();
  const [isLampOn, setLampOn] = useAtom(deskLampAtom);
  const [isLitReady, setLitReady] = useState(false);
  const [isCharging, setCharging] = useState(false);
  if (obscured && isCharging) {
    setCharging(false);
  }
  const [trip, setTrip] = useState<Trip>("parked");
  const [FluxCharge, setFluxCharge] = useState<FluxChargeType | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  // Set when the window, not the car, lost focus: switching back to the tab
  // focuses the car again, wherever the pointer is.
  const windowBlurredRef = useRef<boolean>(false);
  // The lights the effect throws on the lamp-lit car.
  const [glow] = useState(createCarGlow);
  // The DOM image gives way once WebGPU has drawn its first frame.
  const isDomHidden = isLampOn && isLitReady;
  const handleLitFail = useCallback(() => setLampOn(false), [setLampOn]);
  const handleLitReady = useCallback(() => setLitReady(true), []);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

  // Start the arrival flashes before the desk is back at full size.
  useEffect(() => {
    if (timeMachineReturning) {
      setTrip((current) => (current === "away" ? "returning" : current));
    }
  }, [timeMachineReturning]);

  // Nothing opened (no session): bring the car back anyway.
  useEffect(() => {
    if (trip !== "away" || openTimeMachine) {
      return;
    }
    const timer = window.setTimeout(
      () => setTrip("returning"),
      RETURN_WITHOUT_TIME_MACHINE_MS
    );
    return () => window.clearTimeout(timer);
  }, [openTimeMachine, trip]);

  const warm = useCallback(() => {
    warmTimeMachine();
    loadFluxCharge()
      .then((component) => setFluxCharge(() => component))
      .catch(() => {
        // Without the effect, a click opens the time machine directly.
      });
  }, []);

  const open = useCallback(() => {
    const button = buttonRef.current;
    if (button) {
      openTimeMachine?.(button);
    }
  }, [openTimeMachine]);

  const handleClick = useCallback(
    (_event: MouseEvent<HTMLButtonElement>) => {
      if (trip === "departing" || trip === "away") {
        return;
      }
      track(AnalyticsEvents.TIME_MACHINE_OPEN);
      // The canvas goes inert behind the time machine, so no leave follows.
      setCharging(false);
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      if (FluxCharge && !reducedMotion) {
        setTrip("departing");
      } else {
        open();
      }
    },
    [FluxCharge, open, trip]
  );
  const handleDeparted = useCallback(() => {
    setTrip("away");
    open();
  }, [open]);
  const handleReturned = useCallback(() => setTrip("parked"), []);
  const startCharging = useCallback(() => {
    warm();
    // Focus comes back to the car as it returns; it should not charge again.
    if (trip === "parked" && !obscured) {
      setCharging(true);
    }
  }, [obscured, trip, warm]);
  const stopCharging = useCallback(() => setCharging(false), []);
  const handleFocus = useCallback(
    (event: FocusEvent<HTMLButtonElement>) => {
      const isWindowReturn = windowBlurredRef.current;
      windowBlurredRef.current = false;
      // Only keyboard focus charges it: a click focuses it too, and focus
      // restored by the browser or the time machine is not a visit.
      if (!isWindowReturn && event.currentTarget.matches(":focus-visible")) {
        startCharging();
      } else {
        warm();
      }
    },
    [startCharging, warm]
  );
  const handleBlur = useCallback((event: FocusEvent<HTMLButtonElement>) => {
    // The car keeps focus while the window is in the background.
    windowBlurredRef.current = document.activeElement === event.currentTarget;
    setCharging(false);
  }, []);

  return (
    <button
      aria-label="Time travel to earlier portfolios"
      className={tw(
        "relative block cursor-pointer rounded-[18px]",
        "outline-none"
      )}
      onBlur={handleBlur}
      onClick={handleClick}
      onFocus={handleFocus}
      onPointerEnter={startCharging}
      onPointerLeave={stopCharging}
      ref={buttonRef}
      style={{ height: HEIGHT, width: WIDTH }}
      type="button"
    >
      <TimecarBody
        bodyRef={bodyRef}
        content={content}
        glow={glow}
        height={HEIGHT}
        isDomHidden={isDomHidden}
        isLampOn={isLampOn}
        onLitFail={handleLitFail}
        onLitReady={handleLitReady}
        parked={trip === "parked"}
        width={WIDTH}
      />
      {FluxCharge ? (
        <FluxCharge
          bodyRef={bodyRef}
          charging={isCharging}
          glow={glow}
          height={HEIGHT}
          image={content.image}
          lampOn={isLampOn}
          obscured={obscured}
          onDeparted={handleDeparted}
          onReturned={handleReturned}
          trip={trip}
          width={WIDTH}
        />
      ) : null}
    </button>
  );
};
