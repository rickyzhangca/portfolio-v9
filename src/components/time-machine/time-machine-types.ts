import { type Camera } from "@/lib/time-machine";
import { type RefObject } from "react";
import { type MotionValue } from "framer-motion";

/**
 * - timeline: zoomed out, initially centred on the newest earlier version.
 * - open: zoomed in on an earlier version, inset by the padding.
 * - closing: zoomed in on the present until it fills the screen again.
 */
export type Phase = "timeline" | "open" | "closing";

/**
 * Everything the camera animates. `crop` turns the present from the whole
 * screen (0) into a window like the others (1); `push` (0 to 1) shoves the
 * windows beside `pushFrom` further out while one is close, the way the
 * canvas's repulsion makes room around an opened card. `open` (0 to 1) is
 * how far a version has opened: the controls move into the room below it.
 */
export interface CameraValues {
  crop: MotionValue<number>;
  open: MotionValue<number>;
  push: MotionValue<number>;
  scale: MotionValue<number>;
  x: MotionValue<number>;
  y: MotionValue<number>;
}

export interface Pose extends Camera {
  crop: number;
  open: number;
  push: number;
}

export interface TimeMachineProps {
  /**
   * The element that holds the canvas. The time machine transforms it into
   * the present's window and restores its style when unmounted.
   */
  canvasWindow: RefObject<HTMLElement | null>;
  /** Called while closing, early enough for the car's arrival flashes. */
  onApproaching: () => void;
  /** Called once the canvas fills the screen again. */
  onClosed: () => void;
  /**
   * Called while closing, once the canvas is nearly full size: its toolbar
   * can fade back in while the camera settles.
   */
  onLanding: () => void;
}
