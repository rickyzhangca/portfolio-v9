import { useCallback } from "react";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";

interface CanvasControlSliderProps {
  format: (value: number) => string;
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  step: number;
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
  value,
}: CanvasControlSliderProps) => {
  // Fractional steps (0.05, 0.5) land on float noise; keep the step's digits.
  const handleChange = useCallback(
    (next: number) => onChange(Number(next.toFixed(4))),
    [onChange]
  );
  const fraction =
    max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <div className="group relative">
      <RangeSlider
        label={label}
        max={max}
        min={min}
        onChange={handleChange}
        showValue={false}
        size="sm"
        step={step}
        value={value}
      />
      <span
        aria-hidden="true"
        className={THUMB_SHADOW}
        style={{
          left: `clamp(0px, calc(${fraction * 100}% - ${THUMB_WIDTH_PX / 2}px), calc(100% - ${THUMB_WIDTH_PX}px))`,
        }}
      />
      <span
        aria-hidden="true"
        className="absolute top-0 right-1 text-[13px] font-medium text-neutral-500 tabular-nums"
      >
        {format(value)}
      </span>
    </div>
  );
};
