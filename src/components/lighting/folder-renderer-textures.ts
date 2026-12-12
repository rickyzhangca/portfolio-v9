import {
  LOGO_DENSITY,
  MAX_LIVE_CARDS,
  PRT_TILES,
} from "./folder-renderer-constants";
import type { FolderLogoInput } from "./folder-renderer-types";
import { TEXTURE_USAGE } from "./gpu";

export const loadStraightRgbaTexture = async (
  device: GPUDevice,
  src: string
) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [bitmap.width, bitmap.height],
    usage: TEXTURE_USAGE,
  });
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { premultipliedAlpha: false, texture },
    [bitmap.width, bitmap.height]
  );
  bitmap.close();
  return texture;
};

export const packPrtStrip = (
  source: Uint8ClampedArray,
  stripWidth: number,
  tileHeight: number
) => {
  const tileWidth = Math.max(1, Math.floor(stripWidth / PRT_TILES));
  const stride = stripWidth * 4;
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * 2);
  for (let y = 0; y < tileHeight; y += 1) {
    const rowOffset = y * stride;
    const dstRow = y * tileWidth * 4;
    for (let x = 0; x < tileWidth; x += 1) {
      const dst = dstRow + x * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        packed[dst + channel] =
          source[rowOffset + (channel * tileWidth + x) * 4] ?? 0;
        packed[layerBytes + dst + channel] =
          source[rowOffset + ((channel + 4) * tileWidth + x) * 4] ?? 0;
      }
    }
  }
  return { packed, tileWidth };
};

export const loadPrtTexture = async (device: GPUDevice, src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  const strip = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
  });
  const stripWidth = strip.width;
  const tileHeight = Math.max(1, strip.height);
  const canvas = new OffscreenCanvas(stripWidth, tileHeight);
  const context = canvas.getContext("2d");
  if (!context) {
    strip.close();
    throw new Error("No 2D context for folder PRT unpacking");
  }
  context.drawImage(strip, 0, 0);
  const source = context.getImageData(0, 0, stripWidth, tileHeight).data;
  strip.close();

  const { packed, tileWidth } = packPrtStrip(source, stripWidth, tileHeight);
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, 2],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, 2]
  );
  return texture;
};

export const rasterizeLogo = async (logo: FolderLogoInput) => {
  const image = new Image();
  image.src = logo.src;
  await image.decode();
  const canvas = new OffscreenCanvas(
    Math.ceil(logo.rect.width * LOGO_DENSITY),
    Math.ceil(logo.rect.height * LOGO_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder logo");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

export const createBlankTexture = (device: GPUDevice) =>
  device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: TEXTURE_USAGE,
  });

export const createBlankTextureArray = (
  device: GPUDevice,
  layers = MAX_LIVE_CARDS
) =>
  device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, layers],
    usage: TEXTURE_USAGE,
  });

export const loadOptionalBitmap = async (
  src: string | undefined
): Promise<ImageBitmap | null> => {
  if (!src) {
    return null;
  }
  try {
    const response = await fetch(src);
    if (!response.ok) {
      return null;
    }
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
};
