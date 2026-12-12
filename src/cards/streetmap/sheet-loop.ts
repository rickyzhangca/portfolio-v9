import {
  CLOSED_POSE,
  type FoldPose,
  getCloseDuration,
  getClosePose,
  getOpenDuration,
  getOpenPose,
  OPEN_POSE,
} from "@/lib/map-fold";
import { type MapView, panMapView, zoomMapView } from "@/lib/map-view";
import type { MapTiles } from "./map-tiles";
import {
  CLOSE_HANDOFF_LEAD_S,
  FLING_DECAY,
  FLING_STOP,
  ZOOM_RATE,
} from "./sheet-config";
import type { SheetPoint } from "./sheet-input-types";
import { getBounds } from "./sheet-tiles";

interface SheetLoopOptions {
  frameSize: { height: number; width: number };
  getTiles: () => MapTiles | null;
  getView: () => MapView;
  onClosed: () => void;
  onClosing: () => void;
  paintFront: () => void;
  renderPose: () => void;
  setView: (view: MapView) => void;
}

export const createSheetLoop = (options: SheetLoopOptions) => {
  let pose: FoldPose = CLOSED_POSE;
  let motion: {
    direction: "open" | "close";
    from: FoldPose;
    handedOff: boolean;
    start: number;
  } | null = null;
  let frame = 0;
  let disposed = false;
  let poseDirty = true;
  let mapDirty = true;
  let fling: { vx: number; vy: number } | null = null;
  let zoom: { anchor: SheetPoint; remaining: number } | null = null;
  let lastFrameTime = 0;
  const schedule = () => {
    if (!(frame || disposed)) {
      frame = requestAnimationFrame(tick);
    }
  };
  function tick(now: number) {
    frame = 0;
    if (disposed) {
      return;
    }
    const elapsed = lastFrameTime
      ? Math.min(0.05, (now - lastFrameTime) / 1000)
      : 1 / 60;
    lastFrameTime = now;
    let busy = false;
    if (motion) {
      const t = (now - motion.start) / 1000;
      const duration =
        motion.direction === "open" ? getOpenDuration() : getCloseDuration();
      if (t >= duration) {
        pose = motion.direction === "open" ? OPEN_POSE : CLOSED_POSE;
        const closed = motion.direction === "close";
        motion = null;
        poseDirty = true;
        if (closed) {
          options.renderPose();
          options.onClosed();
          return;
        }
      } else {
        if (
          motion.direction === "close" &&
          !motion.handedOff &&
          duration - t <= CLOSE_HANDOFF_LEAD_S
        ) {
          motion.handedOff = true;
          options.onClosing();
        }
        pose =
          motion.direction === "open"
            ? getOpenPose(t, motion.from)
            : getClosePose(t, motion.from);
        poseDirty = true;
        busy = true;
      }
    }
    if (fling) {
      options.setView(
        panMapView(options.getView(), fling.vx * elapsed, fling.vy * elapsed)
      );
      const decay = Math.exp(-FLING_DECAY * elapsed);
      fling = { vx: fling.vx * decay, vy: fling.vy * decay };
      if (Math.hypot(fling.vx, fling.vy) < FLING_STOP) {
        fling = null;
      } else {
        busy = true;
      }
    }
    const tiles = options.getTiles();
    if (zoom && tiles) {
      const step = zoom.remaining * (1 - Math.exp(-ZOOM_RATE * elapsed));
      options.setView(
        zoomMapView(
          options.getView(),
          Math.exp(step),
          zoom.anchor,
          getBounds(tiles),
          options.frameSize
        )
      );
      zoom.remaining -= step;
      if (Math.abs(zoom.remaining) < 0.002) {
        zoom = null;
      } else {
        busy = true;
      }
    }
    if (mapDirty) {
      mapDirty = false;
      options.paintFront();
    }
    if (poseDirty) {
      poseDirty = false;
      options.renderPose();
    }
    if (busy) {
      schedule();
    } else {
      lastFrameTime = 0;
    }
  }
  return {
    clearZoom: () => {
      zoom = null;
    },
    destroy: () => {
      disposed = true;
      cancelAnimationFrame(frame);
    },
    getPose: () => pose,
    markMap: () => {
      mapDirty = true;
      schedule();
    },
    markPose: () => {
      poseDirty = true;
      schedule();
    },
    schedule,
    setFling: (next: typeof fling) => {
      fling = next;
    },
    startMotion: (direction: "open" | "close") => {
      motion = {
        direction,
        from: pose,
        handedOff: false,
        start: performance.now(),
      };
      fling = null;
      zoom = null;
      schedule();
    },
    zoomBy: (factor: number, anchor: SheetPoint) => {
      zoom = { anchor, remaining: (zoom?.remaining ?? 0) + Math.log(factor) };
      fling = null;
      schedule();
    },
  };
};
