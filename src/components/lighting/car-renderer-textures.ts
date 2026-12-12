import { TEXTURE_USAGE } from "./gpu";

/** 6 directional ring lights + zenith + hemispherical ambient sky. */
export const PRT_TILES = 8;

// Premultiplied, so the maps' mip levels filter without dark fringes; the
// shader divides by coverage again.
export const loadBitmap = async (src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

// Surrounds the image with transparent texels. The car fills its photo to
// the edge, so wide shadow taps read the clamped edge of coarse mip levels
// and the shadow broke into stepped blocks.
export const padBitmap = (bitmap: ImageBitmap, pad: number) => {
  const canvas = new OffscreenCanvas(
    bitmap.width + pad * 2,
    bitmap.height + pad * 2
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for texture padding");
  }
  context.drawImage(bitmap, pad, pad);
  bitmap.close();
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

export const loadPrtBitmap = async (src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
  });
};

// Unpacks the 8-tile grayscale Cycles PRT strip into a 2-layer RGBA buffer
// (layer 0: ring 0..3; layer 1: ring 4..5, zenith, ambient sky).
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

export const createPrtTexture = (device: GPUDevice, strip: ImageBitmap) => {
  const stripWidth = strip.width;
  const tileHeight = Math.max(1, strip.height);
  const canvas = new OffscreenCanvas(stripWidth, tileHeight);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for PRT unpacking");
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
