import type { Dispatch, SetStateAction } from "react";
import type { MossWorldRefs } from "./moss-world-refs";

export interface MossInputOptions {
  handleNextSlide: () => void;
  hitTestScreenPoint: (x: number, y: number) => boolean;
  refs: MossWorldRefs;
  resetCamera: () => void;
  selectProject: (index: number, direction?: number) => void;
  setIsDragging: Dispatch<SetStateAction<boolean>>;
  setIsHoveringScreen: Dispatch<SetStateAction<boolean>>;
  setTapPulse: Dispatch<SetStateAction<number>>;
  wakeLoop: () => void;
  zoomInPlace: (zoom: number) => void;
}

export const DRAG_THRESHOLD_PX = 5;

const WHEEL_LINE_PX = 16;

export const normalizeWheelDeltaY = (event: WheelEvent, vh: number): number => {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaY * WHEEL_LINE_PX;
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaY * vh;
  }
  return event.deltaY;
};
