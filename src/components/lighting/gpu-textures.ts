/** GPUTextureUsage.COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT */
export const TEXTURE_USAGE = 0x16;

const mipLevels = (width: number, height: number) =>
  Math.floor(Math.log2(Math.max(width, height))) + 1;

export async function uploadMipmappedTextureLayer(
  device: GPUDevice,
  texture: GPUTexture,
  bitmap: ImageBitmap,
  layer: number,
  signal?: AbortSignal
) {
  const { width, height } = bitmap;
  const sizes = Array.from(
    { length: mipLevels(width, height) },
    (_, level) =>
      [
        Math.max(1, Math.floor(width / 2 ** level)),
        Math.max(1, Math.floor(height / 2 ** level)),
      ] as const
  );
  const mips = await Promise.allSettled(
    sizes.map(([resizeWidth, resizeHeight], level) =>
      level === 0
        ? bitmap
        : createImageBitmap(bitmap, {
            colorSpaceConversion: "none",
            premultiplyAlpha: "premultiply",
            resizeHeight,
            resizeQuality: "high",
            resizeWidth,
          })
    )
  );
  try {
    signal?.throwIfAborted();
    for (const [level, mip] of mips.entries()) {
      if (mip.status === "rejected") {
        throw mip.reason;
      }
      device.queue.copyExternalImageToTexture(
        { source: mip.value },
        {
          mipLevel: level,
          origin: [0, 0, layer],
          premultipliedAlpha: true,
          texture,
        },
        sizes[level]
      );
    }
  } finally {
    for (const mip of mips) {
      if (mip.status === "fulfilled") {
        mip.value.close();
      }
    }
  }
}

/**
 * WebGPU has no generateMipmap; the browser's high-quality resize builds
 * each level. The bitmaps are closed after upload.
 */
export const createMipmappedTextureArray = async (
  device: GPUDevice,
  bitmaps: ImageBitmap[],
  layers = bitmaps.length
) => {
  const [first] = bitmaps;
  if (!first) {
    throw new Error("No bitmaps to upload");
  }
  const { width, height } = first;
  const texture = device.createTexture({
    format: "rgba8unorm",
    mipLevelCount: mipLevels(width, height),
    size: [width, height, layers],
    usage: TEXTURE_USAGE,
  });
  const results = await Promise.allSettled(
    bitmaps.map((bitmap, layer) =>
      uploadMipmappedTextureLayer(device, texture, bitmap, layer)
    )
  );
  const failed = results.find((result) => result.status === "rejected");
  if (failed) {
    texture.destroy();
    throw failed.reason;
  }
  return texture;
};

/** Uploads a bitmap with a full mip chain. */
export const createMipmappedTexture = (
  device: GPUDevice,
  bitmap: ImageBitmap
) => createMipmappedTextureArray(device, [bitmap]);
