import NumberFlow from "@number-flow/react";
import { useAtom } from "jotai";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useRef,
} from "react";
import { lampConfigAtom } from "@/context/atoms";
import { SNAPSHOT_TWIN } from "./canvas-control-slider";

/**
 * The dial's well bleeds through the popover's padding, stopping 1.5px short
 * of the glass's hairline rim so it runs unbroken.
 */
const WELL =
  "relative -mx-[calc(0.75rem_-_1.5px)] flex h-40 touch-none items-center justify-center overflow-hidden bg-current/[0.06] select-none";
/**
 * The angle reads as the sliders' values do (`CanvasControlSlider`), in
 * their type and grey, at the well's right middle and on their right edge:
 * the well bleeds 10.5px past the panel's content, whose sliders sit 4px in
 * (`px-1`) with their value 4px in again (`right-1`).
 */
const CAPTION =
  "pointer-events-none absolute top-1/2 right-[18.5px] -translate-y-1/2 text-[13px] font-medium text-neutral-500 tabular-nums";
const DIAL_SIZE = 124;
/** The sliders' digit roll (`CanvasControlSlider`). */
const SPIN_TIMING = {
  duration: 380,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
} as const satisfies EffectTiming;
const ANGLE_STEP = 5;
const ANGLE_STEP_LARGE = 15;

const ANGLE_KEYS: Partial<Record<string, number>> = {
  ArrowDown: -1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

/**
 * Nocturne's horizon strip seen from above: the desk as a dial, the strip on
 * its rim at the light's direction (the same screen azimuth the desk uses).
 * Dragging round the dial swings every shadow and rim light round the desk;
 * the strip's height has its own slider.
 */
export const LightDirectionDial = () => {
  const [config, setConfig] = useAtom(lampConfigAtom);
  const draggingRef = useRef<boolean>(false);
  const { nocturneAngleDeg } = config;
  const radians = (nocturneAngleDeg * Math.PI) / 180;
  const radius = DIAL_SIZE / 2;
  const x = radius + Math.cos(radians) * radius;
  const y = radius + Math.sin(radians) * radius;

  const setAngle = useCallback(
    (angleDeg: number) =>
      setConfig((current) => ({
        ...current,
        nocturneAngleDeg: Math.round(((angleDeg % 360) + 360) % 360),
      })),
    [setConfig]
  );

  const setFromEvent = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    // The middle has no direction; keep the current one.
    if (Math.hypot(dx, dy) < 2) {
      return;
    }
    setAngle((Math.atan2(dy, dx) * 180) / Math.PI);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    draggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setFromEvent(event);
  };
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      setFromEvent(event);
    }
  };
  const handlePointerEnd = () => {
    draggingRef.current = false;
  };

  // Right and up turn the light clockwise round the desk.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = ANGLE_KEYS[event.key];
    if (direction === undefined) {
      return;
    }
    event.preventDefault();
    const step = event.shiftKey ? ANGLE_STEP_LARGE : ANGLE_STEP;
    setAngle(nocturneAngleDeg + direction * step);
  };

  return (
    <div className={WELL} data-testid="light-direction">
      <div
        aria-label="Light direction"
        aria-valuemax={359}
        aria-valuemin={0}
        aria-valuenow={nocturneAngleDeg}
        aria-valuetext={`${nocturneAngleDeg}°`}
        className="relative cursor-crosshair rounded-full bg-current/[0.04] outline outline-current/15 focus-visible:outline-2 focus-visible:outline-current/60"
        onKeyDown={handleKeyDown}
        onLostPointerCapture={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        role="slider"
        style={{ height: DIAL_SIZE, width: DIAL_SIZE }}
        tabIndex={0}
      >
        <div className="pointer-events-none absolute inset-[22%] rounded-full border border-dashed border-current/15" />
        <div className="pointer-events-none absolute top-1/2 left-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current/30" />
        {/* The light's path across the desk, from the strip to the middle. */}
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 h-px origin-left bg-linear-to-l from-current/30 to-transparent"
          data-light-beam
          style={{
            transform: `rotate(${nocturneAngleDeg}deg)`,
            width: radius,
          }}
        />
        <div
          className="pointer-events-none absolute top-0 left-0 flex h-3 w-10 items-center justify-center"
          data-light-strip
          style={{
            transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${nocturneAngleDeg + 90}deg)`,
          }}
        >
          <div className="absolute inset-0 rounded-full bg-[#bcd8ff]/50 blur-sm" />
          <div className="h-[3px] w-8 rounded-full bg-[#eef5ff] shadow-[0_0_0_1px_rgb(0_0_0/0.3)]" />
        </div>
      </div>
      <span aria-hidden="true" className={CAPTION}>
        <NumberFlow
          spinTiming={SPIN_TIMING}
          suffix="°"
          value={nocturneAngleDeg}
        />
        <span className={SNAPSHOT_TWIN} data-snapshot-text="">
          {`${new Intl.NumberFormat().format(nocturneAngleDeg)}°`}
        </span>
      </span>
    </div>
  );
};
