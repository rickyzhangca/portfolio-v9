import { panMapView, zoomMapView } from "@/lib/map-view";
import { type SheetInput, toFrame } from "./sheet-input-types";

export const createSheetPointer = (input: SheetInput) => {
  const { openScale, sheet } = input;
  const pointers = new Map<number, { x: number; y: number }>();
  let samples: { t: number; x: number; y: number }[] = [];

  const onPointerDown = (event: PointerEvent) => {
    if (
      !input.interactive() ||
      (event.pointerType === "mouse" && event.button !== 0)
    ) {
      return;
    }
    sheet.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    input.setFling(null);
    input.clearZoom();
    samples = [{ t: event.timeStamp, x: event.clientX, y: event.clientY }];
    sheet.style.cursor = "grabbing";
  };
  const onPointerMove = (event: PointerEvent) => {
    const previous = pointers.get(event.pointerId);
    const tiles = input.getTiles();
    if (!(previous && tiles)) {
      return;
    }
    if (pointers.size === 1) {
      const dx = (event.clientX - previous.x) / openScale;
      const dy = (event.clientY - previous.y) / openScale;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      input.setView(panMapView(input.getView(), dx, dy));
      samples.push({
        t: event.timeStamp,
        x: event.clientX,
        y: event.clientY,
      });
      samples = samples.filter(({ t }) => event.timeStamp - t < 100);
      return;
    }
    // Two fingers: zoom by their spread around their midpoint, and move with it.
    const [a, b] = [...pointers.values()];
    const before = {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [c, d] = [...pointers.values()];
    const after = {
      d: Math.hypot(c.x - d.x, c.y - d.y),
      x: (c.x + d.x) / 2,
      y: (c.y + d.y) / 2,
    };
    let next = panMapView(
      input.getView(),
      (after.x - before.x) / openScale,
      (after.y - before.y) / openScale
    );
    if (before.d > 0) {
      next = zoomMapView(
        next,
        after.d / before.d,
        toFrame(input, after.x, after.y),
        input.bounds(tiles),
        input.frameSize
      );
    }
    input.setView(next);
    samples = [];
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) {
      return;
    }
    if (pointers.size > 0) {
      samples = [];
      return;
    }
    sheet.style.cursor = "";
    const [first] = samples;
    const last = samples.at(-1);
    if (
      first &&
      last &&
      last.t - first.t > 0 &&
      event.timeStamp - last.t < 60
    ) {
      const seconds = (last.t - first.t) / 1000;
      const vx = (last.x - first.x) / seconds / openScale;
      const vy = (last.y - first.y) / seconds / openScale;
      if (Math.hypot(vx, vy) > 60) {
        input.setFling({ vx, vy });
        input.schedule();
      }
    }
    samples = [];
  };
  return {
    clear: () => {
      pointers.clear();
      sheet.style.cursor = "";
    },
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
};
