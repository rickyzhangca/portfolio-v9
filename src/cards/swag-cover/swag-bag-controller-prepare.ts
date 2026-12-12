import foldsUrl from "@/assets/swag/bag-wrinkles.png";
import { type BagSimulation, createBagSimulation } from "@/lib/swag-bag";
import {
  FOLD_CELL,
  FOLD_LEVELS,
  loadImage,
} from "./swag-bag-controller-config";
import {
  type BagPrint,
  createSwagBagRenderer,
  type SwagBagRenderer,
} from "./swag-bag-renderer";

/** Loads the stickers and folds, then builds the renderer and the simulation. */
export const prepareBag = async (
  canvas: HTMLCanvasElement,
  srcs: readonly string[],
  print: BagPrint,
  isOpen: boolean
) => {
  const [foldImage, ...images] = await Promise.all([
    loadImage(foldsUrl),
    ...srcs.map(loadImage),
  ]);
  if (!foldImage) {
    throw new Error("Folds unavailable");
  }
  const aspects = images.map((image) =>
    image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1
  );
  const renderer: SwagBagRenderer | null = createSwagBagRenderer(
    canvas,
    images,
    aspects,
    print,
    { cell: FOLD_CELL, image: foldImage, levels: FOLD_LEVELS }
  );
  if (!renderer) {
    throw new Error("WebGL2 unavailable");
  }
  const simulation: BagSimulation = createBagSimulation(aspects, {
    open: isOpen,
  });
  return { renderer, simulation };
};
