import carLightUrl from "@/assets/timecar/car-light.avif";
import { CAR_LIGHT_COUNT, CAR_LIGHT_TILES } from "@/lib/flux-charge";
import { CAR_LIGHT_TINT } from "./charge-config";

let carLightMaps: Promise<HTMLCanvasElement[]> | undefined;

export const resetCarLight = () => {
  carLightMaps = undefined;
};

/** Split a tile each frame so reading back the sheet does not hold a frame. */
export const loadCarLight = () => {
  carLightMaps ??= (async () => {
    const response = await fetch(carLightUrl);
    const bitmap = await createImageBitmap(await response.blob());
    const tileWidth = Math.round(bitmap.width / CAR_LIGHT_COUNT);
    const maps: HTMLCanvasElement[] = [];
    for (let index = 0; index < CAR_LIGHT_COUNT; index += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: one tile a frame, on purpose.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const tile = document.createElement("canvas");
      tile.width = tileWidth;
      tile.height = bitmap.height;
      const tileContext = tile.getContext("2d", { willReadFrequently: true });
      if (!tileContext) {
        throw new Error("No 2D context for the car's light");
      }
      tileContext.drawImage(
        bitmap,
        index * tileWidth,
        0,
        tileWidth,
        bitmap.height,
        0,
        0,
        tileWidth,
        bitmap.height
      );
      const pixels = tileContext.getImageData(0, 0, tileWidth, bitmap.height);
      const [red, green, blue] =
        index >= CAR_LIGHT_TILES.rimFront
          ? CAR_LIGHT_TINT.rim
          : CAR_LIGHT_TINT.cold;
      const { data } = pixels;
      for (let at = 0; at < data.length; at += 4) {
        data[at + 3] = data[at] ?? 0;
        data[at] = red;
        data[at + 1] = green;
        data[at + 2] = blue;
      }
      tileContext.putImageData(pixels, 0, 0);
      maps.push(tile);
    }
    bitmap.close();
    return maps;
  })();
  return carLightMaps;
};
