import { useCallback } from "react";
import { tw } from "@/lib/utils";
import { FADE_MS, STEP_BUTTON_PX } from "./time-machine-constants";

export interface WindowLabelProps {
  children: string;
  index: number;
  /** Its window's button has keyboard focus. */
  isHighlighted: boolean;
  isShown: boolean;
  register: (index: number, element: HTMLParagraphElement | null) => void;
}

/** A window's date under it; the stage moves it with the window. */
export const WindowLabel = ({
  children,
  index,
  isHighlighted,
  isShown,
  register,
}: WindowLabelProps) => {
  const handleRef = useCallback(
    (element: HTMLParagraphElement | null) => register(index, element),
    [index, register]
  );
  return (
    <p
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-[5] flex -translate-x-1/2 items-center justify-center whitespace-nowrap"
      ref={handleRef}
      style={{
        height: STEP_BUTTON_PX,
        opacity: isShown ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease`,
      }}
    >
      <span
        className={tw(
          "rounded-full px-2.5 py-0.5 text-sm font-medium transition-colors",
          isHighlighted && "bg-white text-black"
        )}
        // Brightens as its window lifts (`--lift`, written by the stage).
        style={
          isHighlighted
            ? undefined
            : { color: "rgb(255 255 255 / calc(0.75 + 0.25 * var(--lift, 0)))" }
        }
      >
        {children}
      </span>
    </p>
  );
};
