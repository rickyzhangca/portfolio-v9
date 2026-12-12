import type { MapBounds, MapView } from "@/lib/map-view";
import type { MapTiles } from "./map-tiles";

export interface SheetPoint {
  x: number;
  y: number;
}

export interface SheetInput {
  bounds: (tiles: MapTiles) => MapBounds;
  clearZoom: () => void;
  frameOffset: SheetPoint;
  frameSize: { height: number; width: number };
  getTiles: () => MapTiles | null;
  getView: () => MapView;
  interactive: () => boolean;
  openScale: number;
  schedule: () => void;
  setFling: (fling: { vx: number; vy: number } | null) => void;
  setView: (view: MapView) => void;
  sheet: HTMLDivElement;
  stage: HTMLDivElement;
  zoomBy: (factor: number, anchor: SheetPoint) => void;
}

export const toFrame = (
  input: SheetInput,
  clientX: number,
  clientY: number
) => {
  const rect = input.stage.getBoundingClientRect();
  return {
    x:
      (clientX - (rect.left + rect.width / 2)) / input.openScale -
      input.frameOffset.x,
    y:
      (clientY - (rect.top + rect.height / 2)) / input.openScale -
      input.frameOffset.y,
  };
};
