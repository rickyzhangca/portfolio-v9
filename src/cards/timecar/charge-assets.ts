import { TRACKS } from "./charge-config";
import { loadCarLight, resetCarLight } from "./charge-light-maps";
import { loadOutline, type Outline } from "./charge-outline";
import type { Trip } from "./flux-charge";
import type { TripRenderer } from "./trip-renderer";

interface ChargeAssets {
  disposed: boolean;
  lightMaps: HTMLCanvasElement[] | undefined;
  outline: Outline;
  renderer: TripRenderer | undefined;
  requestOutline: () => void;
}

export const createChargeAssets = (
  shaderCanvas: HTMLCanvasElement,
  image: string,
  width: number,
  height: number,
  getTrip: () => Trip
): ChargeAssets => {
  let outlineRequested = false;
  const assets: ChargeAssets = {
    disposed: false,
    lightMaps: undefined,
    outline: { alpha: undefined, coils: [], edges: [], image: undefined },
    renderer: undefined,
    requestOutline: () => {
      if (outlineRequested) {
        return;
      }
      outlineRequested = true;
      loadOutline(image, width, height)
        .then(async (loaded) => {
          assets.outline = loaded;
          if (!loaded.image || assets.disposed) {
            return;
          }
          const { createTripRenderer } = await import("./trip-renderer");
          if (assets.disposed) {
            return;
          }
          const created = await createTripRenderer(shaderCanvas, loaded.image, {
            front: width * TRACKS.front,
            height,
            rear: width * TRACKS.rear,
            rows: [height * TRACKS.rows[0], height * TRACKS.rows[1]],
            width,
          });
          if (assets.disposed) {
            created.destroy();
            return;
          }
          assets.renderer = created;
          const trip = getTrip();
          if (trip !== "parked") {
            created.prepareSteam(trip !== "departing");
          }
        })
        .catch(() => {
          // A missing outline or WebGL2 still leaves the DOM car usable.
        });
    },
  };
  loadCarLight()
    .then((maps) => {
      assets.lightMaps = maps;
    })
    .catch(() => {
      resetCarLight();
    });
  return assets;
};
