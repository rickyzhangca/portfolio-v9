import type { StreetmapCardContent } from "@/cards/registry";
import type { MapBounds, MapView } from "@/lib/map-view";
import { MapTiles } from "./map-tiles";
import { getFrameSize, getPrintLayout } from "./sheet-config";
import { TileIndex } from "./tile-index";

const listeners = new Set<() => void>();
const notifyTiles = () => {
  for (const listener of listeners) {
    listener();
  }
};
let indexRequest: Promise<TileIndex> | null = null;
let sharedTiles: MapTiles | null = null;
let lastView: MapView | null = null;

export const subscribeTiles = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getLastView = () => lastView;
export const setLastView = (view: MapView) => {
  lastView = view;
};
export const loadTiles = (base: string) => {
  indexRequest ??= TileIndex.load(base, notifyTiles);
  return indexRequest.then((index) => {
    sharedTiles ??= new MapTiles(index, notifyTiles);
    return sharedTiles;
  });
};
export const getBounds = (tiles: MapTiles): MapBounds => {
  const [x0, y0, x1, y1] = tiles.index.meta.bounds;
  return { x0, x1, y0, y1 };
};

/** Fetch the index and first view's tiles before opening. */
export const prefetchStreetmap = (
  content: StreetmapCardContent,
  compact: boolean
) => {
  loadTiles(content.tileBase).then(
    (tiles) =>
      tiles.prefetch(
        lastView ?? (compact ? content.compactView : content.view),
        getFrameSize(getPrintLayout(compact)),
        2.5
      ),
    () => {
      // The sheet shows the failure once it is opened.
    }
  );
};
