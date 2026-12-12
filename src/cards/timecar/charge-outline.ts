import { findEdgePoints, isCoilColor, type Point } from "@/lib/flux-charge";

export interface Outline {
  alpha: Uint8Array | undefined;
  coils: Point[];
  edges: Point[];
  image: HTMLImageElement | undefined;
}

export const loadOutline = async (
  src: string,
  width: number,
  height: number
): Promise<Outline> => {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return { alpha: undefined, coils: [], edges: [], image };
  }
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const alpha = new Uint8Array(width * height);
  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = data[index * 4 + 3] ?? 0;
  }
  return {
    alpha,
    coils: findCoils(image, width, height),
    edges: findEdgePoints(alpha, width, height),
    image,
  };
};

/** Find the thinned cyan conduit ridges at the photo's own resolution. */
const findCoils = (image: HTMLImageElement, width: number, height: number) => {
  const density = Math.max(1, Math.round(image.naturalWidth / width));
  const canvas = document.createElement("canvas");
  canvas.width = width * density;
  canvas.height = height * density;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return [];
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const w = canvas.width;
  const h = canvas.height;
  const isCoilAt = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= w || py >= h) {
      return false;
    }
    const i = (py * w + px) * 4;
    return isCoilColor(
      data[i] ?? 0,
      data[i + 1] ?? 0,
      data[i + 2] ?? 0,
      data[i + 3] ?? 0
    );
  };
  const seen = new Set<number>();
  const coils: Point[] = [];
  const step = Math.max(1, Math.round(density * 0.75));
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      if (!isCoilAt(px, py)) {
        continue;
      }
      const deepInterior =
        isCoilAt(px - step * 2, py) &&
        isCoilAt(px + step * 2, py) &&
        isCoilAt(px, py - step * 2) &&
        isCoilAt(px, py + step * 2);
      if (deepInterior) {
        continue;
      }
      const gx = Math.floor(px / step);
      const gy = Math.floor(py / step);
      const cellKey = gy * 4096 + gx;
      if (seen.has(cellKey)) {
        continue;
      }
      seen.add(cellKey);
      coils.push({
        x: (px + 0.5) / density,
        y: (py + 0.5) / density,
      });
    }
  }
  return coils;
};
