import lidNormalsUrl from "@/assets/macbook/lid-normals.webp";
import {
  APPLE_LOGO_PATH,
  APPLE_LOGO_VIEWBOX,
  getAppleLogoRect,
} from "@/lib/macbook-logo";
import { createMipmappedTexture } from "./gpu";
import type { LitQuad } from "./macbook-renderer-types";

/** Logo mask height in texels: sharp past 8 canvas px per local px. */
const LOGO_MASK_HEIGHT = 1024;
/** Clear texels around the logo so mip levels never clamp onto its edge. */
const LOGO_MASK_PAD = 16;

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

// Surrounds the image with transparent texels. Without them, the lid (which
// fills its whole image) blurs against the texture edge: wide shadow taps
// read clamped opaque texels and the shadow turns into stepped copies.
const padBitmap = (bitmap: ImageBitmap, pad: number) => {
  const canvas = new OffscreenCanvas(
    bitmap.width + pad * 2,
    bitmap.height + pad * 2
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for texture padding");
  }
  context.drawImage(bitmap, pad, pad);
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

// The Apple logo rasterised once from its vector path. Its mip chain keeps
// the edge anti-aliased when the lid is small; level 0 keeps it sharp when
// focused.
export const createLogoMask = async (device: GPUDevice) => {
  const scale =
    (LOGO_MASK_HEIGHT - LOGO_MASK_PAD * 2) / APPLE_LOGO_VIEWBOX.height;
  const width = Math.ceil(APPLE_LOGO_VIEWBOX.width * scale) + LOGO_MASK_PAD * 2;
  const canvas = new OffscreenCanvas(width, LOGO_MASK_HEIGHT);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the logo mask");
  }
  context.translate(LOGO_MASK_PAD, LOGO_MASK_PAD);
  context.scale(scale, scale);
  context.fillStyle = "#fff";
  context.fill(new Path2D(APPLE_LOGO_PATH));
  const bitmap = await createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
  return { texture: await createMipmappedTexture(device, bitmap) };
};

export const NO_RECT = [0, 0, 0, 0] as const;

/** The logo mask's box, its clear padding included, in canvas-local px. */
export const getLogoMaskRect = (lid: LitQuad) => {
  const logo = getAppleLogoRect(lid);
  const pad =
    logo.height * (LOGO_MASK_PAD / (LOGO_MASK_HEIGHT - LOGO_MASK_PAD * 2));
  return [
    logo.x - pad,
    logo.y - pad,
    logo.width + pad * 2,
    logo.height + pad * 2,
  ] as const;
};

export const createPaddedTexture = async (device: GPUDevice, src: string) => {
  const image = await loadBitmap(src);
  const pad = Math.ceil(Math.max(image.width, image.height) * 0.12) + 8;
  const bitmap = await padBitmap(image, pad);
  image.close();
  const { width, height } = bitmap;
  const texture = await createMipmappedTexture(device, bitmap);
  return {
    height: height - pad * 2,
    pad,
    texture,
    textureHeight: height,
    textureWidth: width,
    width: width - pad * 2,
  };
};

export const loadMacbookTextures = async (
  device: GPUDevice,
  images: { src: string }[],
  signal: AbortSignal
) => {
  const [logoMask, lidNormals, ...textures] = await Promise.all([
    createLogoMask(device),
    loadBitmap(lidNormalsUrl).then((bitmap) =>
      createMipmappedTexture(device, bitmap)
    ),
    ...images.map((image) => createPaddedTexture(device, image.src)),
  ]);
  if (signal.aborted) {
    logoMask.texture.destroy();
    lidNormals.destroy();
    for (const { texture } of textures) {
      texture.destroy();
    }
    signal.throwIfAborted();
  }
  return { lidNormals, logoMask, textures };
};
