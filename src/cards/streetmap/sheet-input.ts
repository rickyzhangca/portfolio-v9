import { FLING_DECAY } from "./sheet-config";
import type { SheetInput } from "./sheet-input-types";
import { createSheetNavigation } from "./sheet-navigation";
import { createSheetPointer } from "./sheet-pointer";

export const mountSheetInput = (input: SheetInput) => {
  const { sheet } = input;
  const pointer = createSheetPointer(input);
  const { onPointerDown, onPointerMove, onPointerUp } = pointer;
  const {
    onDoubleClick,
    onGestureChange,
    onGestureEnd,
    onGestureStart,
    onKeyDown,
    onWheel,
  } = createSheetNavigation(input, FLING_DECAY);
  const stopTouch = (event: TouchEvent) => {
    event.stopPropagation();
  };
  sheet.addEventListener("pointerdown", onPointerDown);
  sheet.addEventListener("pointermove", onPointerMove);
  sheet.addEventListener("pointerup", onPointerUp);
  sheet.addEventListener("pointercancel", onPointerUp);
  sheet.addEventListener("wheel", onWheel, { passive: false });
  sheet.addEventListener("dblclick", onDoubleClick);
  sheet.addEventListener("touchstart", stopTouch, { passive: true });
  sheet.addEventListener("touchmove", stopTouch, { passive: true });
  sheet.addEventListener("touchend", stopTouch, { passive: true });
  sheet.addEventListener("gesturestart", onGestureStart);
  sheet.addEventListener("gesturechange", onGestureChange);
  sheet.addEventListener("gestureend", onGestureEnd);
  window.addEventListener("keydown", onKeyDown);

  return {
    clear: pointer.clear,
    destroy: () => {
      sheet.removeEventListener("pointerdown", onPointerDown);
      sheet.removeEventListener("pointermove", onPointerMove);
      sheet.removeEventListener("pointerup", onPointerUp);
      sheet.removeEventListener("pointercancel", onPointerUp);
      sheet.removeEventListener("wheel", onWheel);
      sheet.removeEventListener("dblclick", onDoubleClick);
      sheet.removeEventListener("touchstart", stopTouch);
      sheet.removeEventListener("touchmove", stopTouch);
      sheet.removeEventListener("touchend", stopTouch);
      sheet.removeEventListener("gesturestart", onGestureStart);
      sheet.removeEventListener("gesturechange", onGestureChange);
      sheet.removeEventListener("gestureend", onGestureEnd);
      window.removeEventListener("keydown", onKeyDown);
    },
  };
};
