import ipadProUrl from "@/assets/moss-world/ipad-pro.webp?url";
import { buildAsciiGlyphAtlas } from "@/lib/ascii-meadow";
import { getMipCount } from "./moss-renderer-media";
import { CLOUD_DETAIL_SIZE, CLOUD_VOL_SIZE } from "./moss-shaders";

const TEX_MIP_RENDER = 0x16;
const TEX_STORAGE_SAMPLE = 0x0c;
const TEX_SAMPLE_COPY = 0x06;
const BUF_STORAGE_COPY = 0x88;

export const createMossAssets = (device: GPUDevice) => {
  const anisoSampler = device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    maxAnisotropy: 16,
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  const linSampler = device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  const repeatSampler = device.createSampler({
    addressModeU: "repeat",
    addressModeV: "repeat",
    addressModeW: "repeat",
    magFilter: "linear",
    minFilter: "linear",
  });
  const nearSampler = device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "nearest",
    minFilter: "nearest",
    mipmapFilter: "nearest",
  });
  const blankDark = device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: TEX_SAMPLE_COPY,
  });
  device.queue.writeTexture(
    { texture: blankDark },
    new Uint8Array([4, 5, 7, 255]),
    { bytesPerRow: 4 },
    [1, 1]
  );
  const atlas = buildAsciiGlyphAtlas();
  const atlasTex = device.createTexture({
    format: "rgba8unorm",
    size: [atlas.width, atlas.height],
    usage: TEX_SAMPLE_COPY,
  });
  device.queue.writeTexture(
    { texture: atlasTex },
    atlas.rgba.buffer,
    { bytesPerRow: atlas.width * 4 },
    [atlas.width, atlas.height]
  );
  const atlasView = atlasTex.createView();
  const coversBuffer = device.createBuffer({
    size: atlas.covers.byteLength,
    usage: BUF_STORAGE_COPY,
  });
  device.queue.writeBuffer(
    coversBuffer,
    0,
    atlas.covers.buffer,
    atlas.covers.byteOffset,
    atlas.covers.byteLength
  );
  const cloudVolTex = device.createTexture({
    dimension: "3d",
    format: "rgba8unorm",
    size: [CLOUD_VOL_SIZE, CLOUD_VOL_SIZE, CLOUD_VOL_SIZE],
    usage: TEX_STORAGE_SAMPLE,
  });
  const cloudVolView = cloudVolTex.createView({ dimension: "3d" });
  const cloudDetailTex = device.createTexture({
    dimension: "3d",
    format: "rgba8unorm",
    size: [CLOUD_DETAIL_SIZE, CLOUD_DETAIL_SIZE, CLOUD_DETAIL_SIZE],
    usage: TEX_STORAGE_SAMPLE,
  });
  const cloudDetailView = cloudDetailTex.createView({ dimension: "3d" });
  return {
    anisoSampler,
    atlas,
    atlasView,
    blankDark,
    cloudDetailView,
    cloudVolView,
    coversBuffer,
    linSampler,
    nearSampler,
    repeatSampler,
  };
};

export const createMipGenerator =
  (
    device: GPUDevice,
    mipPipeline: GPURenderPipeline,
    linSampler: GPUSampler,
    singleTexLayout: GPUBindGroupLayout
  ) =>
  (texture: GPUTexture, levels: number) => {
    if (levels <= 1) {
      return;
    }
    const encoder = device.createCommandEncoder();
    for (let level = 1; level < levels; level += 1) {
      const view = (mip: number) =>
        texture.createView({
          baseMipLevel: mip,
          dimension: "2d",
          mipLevelCount: 1,
        });
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { loadOp: "clear", storeOp: "store", view: view(level) },
        ],
      });
      pass.setPipeline(mipPipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          entries: [
            { binding: 0, resource: view(level - 1) },
            { binding: 1, resource: linSampler },
          ],
          layout: singleTexLayout,
        })
      );
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
  };

export const decodeIpadTexture = async () => {
  const response = await fetch(ipadProUrl);
  if (!response.ok) {
    throw new Error(`iPad texture request failed (${response.status})`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

export const loadIpadTexture = async (
  device: GPUDevice,
  blankDark: GPUTexture,
  image: Promise<ImageBitmap>,
  mips: Promise<(texture: GPUTexture, levels: number) => void>
) => {
  let ipadChassisTex = blankDark;
  let ipadTexReady = 0;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await image;
    const generateMips = await mips;
    const levels = getMipCount(bitmap.width, bitmap.height);
    const texture = device.createTexture({
      format: "rgba8unorm",
      mipLevelCount: levels,
      size: [bitmap.width, bitmap.height],
      usage: TEX_MIP_RENDER,
    });
    device.queue.copyExternalImageToTexture(
      { source: bitmap },
      { premultipliedAlpha: false, texture },
      [bitmap.width, bitmap.height]
    );
    generateMips(texture, levels);
    ipadChassisTex = texture;
    ipadTexReady = 1;
  } catch (error) {
    console.warn("Moss World is using the procedural iPad chassis.", error);
  } finally {
    bitmap?.close();
  }
  return { ipadChassisTex, ipadTexReady };
};
