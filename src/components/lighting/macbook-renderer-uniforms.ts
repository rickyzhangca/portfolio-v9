import { packReceiverProxies, RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import { packStudioRig, STUDIO_RIG_FLOATS } from "./lighting-rig";
import { getLogoMaskRect, NO_RECT } from "./macbook-renderer-textures";
import type { LitImage, MacbookFrame } from "./macbook-renderer-types";

const GLOBALS_HEADER_FLOATS = 12;
const GLOBALS_CASTERS_OFFSET = GLOBALS_HEADER_FLOATS + STUDIO_RIG_FLOATS;
export const GLOBALS_FLOATS = GLOBALS_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
export const QUAD_FLOATS = 20;

export const packMacbookGlobals = (
  frame: MacbookFrame,
  startTime: number,
  globals: Float32Array
) => {
  globals.set([
    frame.width,
    frame.height,
    frame.intensity,
    (performance.now() - startTime) / 1000,
    frame.light.x,
    frame.light.y,
    frame.light.z,
    0,
    frame.receiverZ,
    frame.drawDeskShadow ? 1 : 0,
    frame.pixelWidth / Math.max(frame.width, 1),
    0,
  ]);
  packStudioRig(frame.rig, globals, GLOBALS_HEADER_FLOATS);
  packReceiverProxies(
    frame.shadows,
    globals,
    GLOBALS_CASTERS_OFFSET,
    frame.shadowOffset,
    frame.shadowOffset
  );
};

interface PaddedTexture {
  pad: number;
  textureHeight: number;
  textureWidth: number;
  width: number;
}

export const writeMacbookQuads = (
  device: GPUDevice,
  frame: MacbookFrame,
  images: LitImage[],
  textures: PaddedTexture[],
  quads: { buffer: GPUBuffer }[],
  lidIndex: number,
  quadData: Float32Array
) => {
  const restingLid = lidIndex === -1 ? undefined : frame.quads[lidIndex];
  for (const [index, quad] of frame.quads.entries()) {
    const image = images[index];
    const texture = textures[index];
    const target = quads[index];
    if (!(image && texture && target)) {
      continue;
    }
    // The shader sees the whole padded texture as the image rect.
    const padPx = (texture.pad * quad.width) / texture.width;
    quadData.set([
      quad.x - padPx,
      quad.y - padPx,
      quad.width + padPx * 2,
      quad.height + padPx * 2,
      texture.textureWidth,
      texture.textureHeight,
      Math.max(0, quad.pad - padPx),
      image.kind === "lid" ? 0 : 1,
      quad.lift,
      0,
      0,
      0,
      ...(image.kind === "lid" ? getLogoMaskRect(quad) : NO_RECT),
      // Stickers get the lid's box too: at night they share its side light.
      ...(restingLid
        ? [restingLid.x, restingLid.y, restingLid.width, restingLid.height]
        : NO_RECT),
    ]);
    device.queue.writeBuffer(target.buffer, 0, quadData);
  }
};
