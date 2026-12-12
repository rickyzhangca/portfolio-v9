import { panMapView, zoomMapView } from "@/lib/map-view";
import { type SheetInput, toFrame } from "./sheet-input-types";

export const createSheetNavigation = (
  input: SheetInput,
  flingDecay: number
) => {
  let gestureScale = 1;
  let gesturing = false;
  const onWheel = (event: WheelEvent) => {
    event.stopPropagation();
    if (!input.interactive()) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    const tiles = input.getTiles();
    if (!tiles) {
      return;
    }
    let unit = 1;
    if (event.deltaMode === 1) {
      unit = 16;
    } else if (event.deltaMode === 2) {
      unit = window.innerHeight;
    }
    if (event.ctrlKey || event.metaKey) {
      if (gesturing) {
        return;
      }
      input.clearZoom();
      input.setView(
        zoomMapView(
          input.getView(),
          Math.exp(-event.deltaY * unit * 0.01),
          toFrame(input, event.clientX, event.clientY),
          input.bounds(tiles),
          input.frameSize
        )
      );
      return;
    }
    input.setFling(null);
    input.setView(
      panMapView(
        input.getView(),
        (-event.deltaX * unit) / input.openScale,
        (-event.deltaY * unit) / input.openScale
      )
    );
  };
  const onGestureStart = (event: Event) => {
    event.preventDefault();
    gesturing = true;
    gestureScale = 1;
  };
  const onGestureChange = (event: Event) => {
    event.preventDefault();
    const gesture = event as Event & {
      clientX: number;
      clientY: number;
      scale: number;
    };
    const tiles = input.getTiles();
    if (!(input.interactive() && tiles)) {
      return;
    }
    input.setView(
      zoomMapView(
        input.getView(),
        gesture.scale / gestureScale,
        toFrame(input, gesture.clientX, gesture.clientY),
        input.bounds(tiles),
        input.frameSize
      )
    );
    gestureScale = gesture.scale;
  };
  const onGestureEnd = (event: Event) => {
    event.preventDefault();
    gesturing = false;
  };
  const onDoubleClick = (event: MouseEvent) => {
    if (!input.interactive()) {
      return;
    }
    input.zoomBy(
      event.shiftKey ? 0.5 : 2,
      toFrame(input, event.clientX, event.clientY)
    );
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      !input.interactive() ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable]")) {
      return;
    }
    const step = 90;
    const moves: Record<string, [number, number]> = {
      ArrowDown: [0, -step],
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      input.setFling({ vx: move[0] * flingDecay, vy: move[1] * flingDecay });
      input.schedule();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      input.zoomBy(1.6, { x: 0, y: 0 });
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      input.zoomBy(1 / 1.6, { x: 0, y: 0 });
    }
  };
  return {
    onDoubleClick,
    onGestureChange,
    onGestureEnd,
    onGestureStart,
    onKeyDown,
    onWheel,
  };
};
