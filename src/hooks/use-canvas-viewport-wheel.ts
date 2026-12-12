import type { RefObject } from "react";
import type { ReactZoomPanPinchRef } from "react-zoom-pan-pinch";

interface WheelOptions {
  cancelPendingPan: () => void;
  height: number;
  isLocked: boolean;
  lockAxisX: boolean;
  transformRef: RefObject<ReactZoomPanPinchRef | null>;
  width: number;
}

export const createWheelHandler =
  ({
    cancelPendingPan,
    height,
    isLocked,
    lockAxisX,
    transformRef,
    width,
  }: WheelOptions) =>
  (event: WheelEvent) => {
    if (isLocked) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
      return;
    }
    event.preventDefault();
    const transform = transformRef.current;
    if (!transform) {
      return;
    }
    cancelPendingPan();
    const current = transform.instance.state;
    let unit = 1;
    if (event.deltaMode === 1) {
      unit = 16;
    } else if (event.deltaMode === 2) {
      unit = height;
    }
    // Zoom remains disabled: scaled Motion layout animations are unreliable.
    transform.setTransform(
      lockAxisX
        ? current.positionX
        : current.positionX -
            event.deltaX * (event.deltaMode === 2 ? width : unit),
      current.positionY - event.deltaY * unit,
      current.scale,
      0
    );
  };
