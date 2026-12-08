import {
  type CSSProperties,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import NumberFlow, { type Format } from "@number-flow/react";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import type { KelvinScaleStop } from "@/lib/color-temperature";

interface CanvasControlSliderProps {
  /** How the value prints, as `Intl.NumberFormat` options. */
  format?: Format;
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  step: number;
  /** The unit after the number (`px`, `K`). */
  suffix?: string;
  /** Paints the whole track as a scale (a colour temperature) instead of a fill. */
  trackStops?: readonly KelvinScaleStop[];
  value: number;
}

/**
 * The kit's resting thumb at `size="sm"`: its 132 × 68 design units at a
 * quarter px each (an 8px track is 32 units), a pill centred on the track,
 * which sits at the foot of the slider (25px tall), and kept half its width
 * from either end.
 */
const THUMB_WIDTH_PX = 33;

/**
 * The resting thumb is a flat white pill with no shadow (the kit casts one
 * only from clear glass, which let the blue fill show through it), lost on
 * the popover's white glass. The slider draws thumb and track on one canvas,
 * so a filter on it shaded the track too. Instead a clear pill the thumb's
 * size and place carries a box shadow, which paints only outside its box:
 * around the thumb, falling on the track beside it. Held, the thumb swells
 * into clear glass, and the shadow goes.
 */
const THUMB_SHADOW =
  "pointer-events-none absolute bottom-1 h-[17px] w-[33px] rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.18),0_2px_6px_rgb(0_0_0/0.1)] transition-[left,opacity] duration-150 ease-out group-active:opacity-0";

/**
 * The kit draws the track 80 design units (20px at `size="sm"`) in from its
 * canvas's left edge, and centres it 12.5px above the slider's foot.
 */
const TRACK_INSET_PX = 20;

/**
 * The track as a scale. The kit's `color` is the fill left of the thumb,
 * painted on its canvas with `fillStyle`, which takes a gradient as well as a
 * colour: given one spanning the whole track, the fill shows the scale up to
 * the thumb, and the glass bends it when held. Right of the thumb the kit
 * paints its grey track, which the same gradient in CSS covers, clipped to
 * start past the thumb (one canvas draws track and thumb, so no layer can lie
 * between them). `--scale-clear` is where it starts from the resting thumb's
 * left edge: its width less the pill's rounding where it crosses the 8px
 * track; held, the thumb swells into a larger lens and the scale steps aside.
 */
const SCALE_OVERLAY =
  "pointer-events-none absolute inset-x-0 bottom-[8.5px] h-2 rounded-full transition-[clip-path] duration-150 ease-out [--scale-clear:31px] group-active:[--scale-clear:40px]";

/** NumberFlow's digit roll, quicker than its default for a dragged value. */
const SPIN_TIMING = {
  duration: 380,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
} as const satisfies EffectTiming;

let gradientContext: CanvasRenderingContext2D | null | undefined;

/** A canvas gradient along a track `width` px long, in the kit's canvas space. */
const createTrackGradient = (
  stops: readonly KelvinScaleStop[],
  width: number
) => {
  gradientContext ??= document.createElement("canvas").getContext("2d");
  const gradient = gradientContext?.createLinearGradient(
    TRACK_INSET_PX,
    0,
    TRACK_INSET_PX + width,
    0
  );
  for (const stop of stops) {
    gradient?.addColorStop(stop.offset, stop.color);
  }
  return gradient;
};

/**
 * A playground setting: the glass slider with its label, and the value in
 * its own unit where the slider would print a bare rounded number.
 */
export const CanvasControlSlider = ({
  format,
  label,
  max,
  min,
  onChange,
  step,
  suffix,
  trackStops,
  value,
}: CanvasControlSliderProps) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);
  const measureRef = useCallback(
    (element: HTMLDivElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (!(element && trackStops)) {
        return;
      }
      setTrackWidth(element.offsetWidth);
      const observer = new ResizeObserver(() =>
        setTrackWidth(element.offsetWidth)
      );
      observer.observe(element);
      observerRef.current = observer;
    },
    [trackStops]
  );
  const trackGradient = useMemo(
    () =>
      trackStops && trackWidth > 0
        ? createTrackGradient(trackStops, trackWidth)
        : undefined,
    [trackStops, trackWidth]
  );
  const scaleBackground = useMemo(
    () =>
      trackStops
        ? `linear-gradient(to right, ${trackStops
            .map((stop) => `${stop.color} ${stop.offset * 100}%`)
            .join(", ")})`
        : undefined,
    [trackStops]
  );
  // Fractional steps (0.05, 0.5) land on float noise; keep the step's digits.
  const handleChange = useCallback(
    (next: number) => onChange(Number(next.toFixed(4))),
    [onChange]
  );
  const fraction =
    max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const thumbLeft = `clamp(0px, calc(${fraction * 100}% - ${THUMB_WIDTH_PX / 2}px), calc(100% - ${THUMB_WIDTH_PX}px))`;
  return (
    <div className="group relative" ref={measureRef}>
      <RangeSlider
        // A gradient is a valid `fillStyle`; the kit only paints with it.
        color={trackGradient as unknown as string | undefined}
        label={label}
        max={max}
        min={min}
        onChange={handleChange}
        showValue={false}
        size="sm"
        step={step}
        value={value}
      />
      {scaleBackground ? (
        <span
          aria-hidden="true"
          className={SCALE_OVERLAY}
          style={
            {
              background: scaleBackground,
              clipPath: `inset(0 0 0 calc(${thumbLeft} + var(--scale-clear)))`,
            } satisfies CSSProperties
          }
        />
      ) : null}
      <span
        aria-hidden="true"
        className={THUMB_SHADOW}
        style={{ left: thumbLeft }}
      />
      <span
        aria-hidden="true"
        className="absolute top-0 right-1 text-[13px] font-medium text-neutral-500 tabular-nums"
      >
        <NumberFlow
          format={format}
          spinTiming={SPIN_TIMING}
          suffix={suffix}
          value={value}
        />
      </span>
    </div>
  );
};
