import { createMipmappedTextureArray, TEXTURE_USAGE } from "./gpu";

export const loadPlaneBitmap = async (
  url: string
): Promise<ImageBitmap | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    return await createImageBitmap(await response.blob(), {
      colorSpaceConversion: "none",
    });
  } catch {
    return null;
  }
};

const createNeutralMapsTexture = (device: GPUDevice): GPUTexture => {
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, 2],
    usage: TEXTURE_USAGE,
  });
  const neutral = new Uint8Array([128, 128, 160, 255, 128, 128, 160, 255]);
  device.queue.writeTexture(
    { texture },
    neutral,
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 2]
  );
  return texture;
};

const createNeutralPrtTexture = (device: GPUDevice): GPUTexture => {
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, 4],
    usage: TEXTURE_USAGE,
  });
  const neutral = new Uint8Array(16).fill(202);
  device.queue.writeTexture(
    { texture },
    neutral,
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 4]
  );
  return texture;
};

export const loadBakedMapsTexture = async (
  device: GPUDevice,
  url: string
): Promise<GPUTexture> => {
  const sheet = await loadPlaneBitmap(url);
  if (!sheet) {
    return createNeutralMapsTexture(device);
  }
  try {
    const { height, width } = sheet;
    const layerHeight = Math.floor(height / 2);
    const makeLayer = (rowIndex: number) => {
      const canvas = new OffscreenCanvas(width, layerHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("No 2D context for paper plane maps");
      }
      ctx.drawImage(
        sheet,
        0,
        rowIndex * layerHeight,
        width,
        layerHeight,
        0,
        0,
        width,
        layerHeight
      );
      return createImageBitmap(canvas, { colorSpaceConversion: "none" });
    };
    const layers = await Promise.all([makeLayer(0), makeLayer(1)]);
    return await createMipmappedTextureArray(device, layers);
  } finally {
    sheet.close();
  }
};

export const loadBakedPrtTexture = async (
  device: GPUDevice,
  url: string
): Promise<GPUTexture> => {
  const sheet = await loadPlaneBitmap(url);
  if (!sheet) {
    return createNeutralPrtTexture(device);
  }
  try {
    const PRT_GRID = 4;
    const canvas = new OffscreenCanvas(sheet.width, sheet.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No 2D context for paper plane PRT");
    }
    ctx.drawImage(sheet, 0, 0);
    const { data, width } = ctx.getImageData(0, 0, sheet.width, sheet.height);
    const tileW = Math.floor(width / PRT_GRID);
    const tileH = Math.floor(sheet.height / PRT_GRID);
    const layerBytes = tileW * tileH * 4;
    const packed = new Uint8Array(layerBytes * PRT_GRID);

    for (let layer = 0; layer < PRT_GRID; layer += 1) {
      const dstBase = layer * layerBytes;
      const srcRowBase = layer * tileH;
      for (let y = 0; y < tileH; y += 1) {
        const srcRow = (srcRowBase + y) * width;
        const dstRow = dstBase + y * tileW * 4;
        for (let x = 0; x < tileW; x += 1) {
          const d = dstRow + x * 4;
          packed[d] = data[(srcRow + x) * 4];
          packed[d + 1] = data[(srcRow + tileW + x) * 4];
          packed[d + 2] = data[(srcRow + tileW * 2 + x) * 4];
          packed[d + 3] = data[(srcRow + tileW * 3 + x) * 4];
        }
      }
    }

    const texture = device.createTexture({
      format: "rgba8unorm",
      size: [tileW, tileH, PRT_GRID],
      usage: TEXTURE_USAGE,
    });
    device.queue.writeTexture(
      { texture },
      packed,
      { bytesPerRow: tileW * 4, rowsPerImage: tileH },
      [tileW, tileH, PRT_GRID]
    );
    return texture;
  } finally {
    sheet.close();
  }
};
