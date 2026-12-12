import { useCallback } from "react";
import { type Size, WINDOW_RADIUS_PX } from "@/lib/time-machine";

export interface LiftShadowProps {
  index: number;
  register: (index: number, element: HTMLDivElement | null) => void;
  /** The window's world size. */
  size: Size;
  timelineScale: number;
}

/**
 * The shadow a lifted window casts, drawn once at the timeline's zoom: the
 * stage only moves and fades it, so nothing re-blurs while it lifts.
 */
export const LiftShadow = ({
  index,
  register,
  size,
  timelineScale,
}: LiftShadowProps) => {
  const handleRef = useCallback(
    (element: HTMLDivElement | null) => register(index, element),
    [index, register]
  );
  const unit = 1 / timelineScale;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-0 origin-top-left opacity-0 will-change-transform"
      ref={handleRef}
      style={{
        borderRadius: WINDOW_RADIUS_PX * unit,
        boxShadow: `0 ${20 * unit}px ${56 * unit}px ${-6 * unit}px rgb(0 0 0 / 0.55)`,
        height: size.height,
        width: size.width,
      }}
    />
  );
};
