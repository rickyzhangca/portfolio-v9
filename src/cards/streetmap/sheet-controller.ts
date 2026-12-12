import type { RefObject } from "react";
import type { StreetmapCardContent } from "@/cards/registry";
import { clampMapView, type MapView } from "@/lib/map-view";
import type { MapTiles } from "./map-tiles";
import { bakeSheetBack } from "./sheet-back";
import { mountSheetInput } from "./sheet-input";
import { createSheetLamp } from "./sheet-lamp";
import { createSheetLoop } from "./sheet-loop";
import { type PanelElements, renderSheetPose } from "./sheet-pose";
import { paintSheetFront } from "./sheet-print";
import { setupSheet } from "./sheet-setup";
import { drawSheetShadow } from "./sheet-shadow";
import {
  getBounds,
  getLastView,
  loadTiles,
  setLastView,
  subscribeTiles,
} from "./sheet-tiles";

interface SheetControllerOptions {
  callbacks: RefObject<{
    onClosed: () => void;
    onClosing: () => void;
    onReady: () => void;
  }>;
  initial: {
    compact: boolean;
    content: StreetmapCardContent;
    lampOn: boolean;
    open: boolean;
    tilt: number;
  };
  panels: PanelElements[];
  shadow: HTMLCanvasElement;
  sheet: HTMLDivElement;
  stage: HTMLDivElement;
}

export const mountSheet = ({
  callbacks,
  initial,
  panels,
  shadow,
  sheet,
  stage,
}: SheetControllerOptions) => {
  const setup = setupSheet(stage, shadow, panels, initial.compact);
  if (!setup) {
    return;
  }
  const {
    cameraScale,
    focusScale,
    frameOffset,
    frameSize,
    openScale,
    shadowState,
    turn,
  } = setup;
  let disposed = false;
  let isOpen = initial.open;
  let isLampOn = initial.lampOn;
  let ready = false;
  let tiles: MapTiles | null = null;
  let failed = false;
  let view: MapView =
    getLastView() ??
    (initial.compact ? initial.content.compactView : initial.content.view);
  let loop: ReturnType<typeof createSheetLoop>;
  let lighting: ReturnType<typeof createSheetLamp>;

  const setView = (next: MapView) => {
    view = tiles ? clampMapView(next, getBounds(tiles), frameSize) : next;
    setLastView(view);
    loop.markMap();
  };
  const paintFront = () => paintSheetFront(setup, panels, tiles, view, failed);
  const renderPose = () => {
    const light = lighting.getLight();
    const placements = renderSheetPose(
      loop.getPose(),
      focusScale,
      turn,
      initial.tilt,
      panels,
      light,
      isLampOn
    );
    drawSheetShadow(shadowState, placements, light);
  };
  loop = createSheetLoop({
    frameSize,
    getTiles: () => tiles,
    getView: () => view,
    onClosed: () => callbacks.current.onClosed(),
    onClosing: () => callbacks.current.onClosing(),
    paintFront,
    renderPose,
    setView,
  });
  lighting = createSheetLamp(stage, cameraScale, loop.markPose);
  const pointer = mountSheetInput({
    bounds: getBounds,
    clearZoom: loop.clearZoom,
    frameOffset,
    frameSize,
    getTiles: () => tiles,
    getView: () => view,
    interactive: () => isOpen && ready && tiles !== null,
    openScale,
    schedule: loop.schedule,
    setFling: loop.setFling,
    setView,
    sheet,
    stage,
    zoomBy: loop.zoomBy,
  });
  const unsubscribeTiles = subscribeTiles(loop.markMap);
  loadTiles(initial.content.tileBase).then(
    (loaded) => {
      if (disposed) {
        return;
      }
      tiles = loaded;
      setView(view);
    },
    () => {
      failed = true;
      loop.markMap();
    }
  );
  const setLamp = (on: boolean) => {
    isLampOn = on;
    lighting.set(on);
  };
  setLamp(isLampOn);
  bakeSheetBack(
    initial.content.cover,
    setup,
    panels,
    () => disposed,
    () => {
      paintFront();
      renderPose();
      ready = true;
      stage.style.visibility = "";
      callbacks.current.onReady();
      if (isOpen) {
        loop.startMotion("open");
      }
    }
  );
  return {
    controls: {
      setLamp: (on: boolean) => {
        if (on !== isLampOn) {
          setLamp(on);
        }
      },
      setOpen: (next: boolean) => {
        if (next === isOpen) {
          return;
        }
        isOpen = next;
        pointer.clear();
        if (ready) {
          loop.startMotion(next ? "open" : "close");
        } else if (!next) {
          callbacks.current.onClosed();
        }
      },
    },
    destroy: () => {
      disposed = true;
      loop.destroy();
      lighting.destroy();
      unsubscribeTiles();
      pointer.destroy();
    },
  };
};
