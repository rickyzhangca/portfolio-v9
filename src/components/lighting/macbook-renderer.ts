import {
  APPLE_LOGO_PATH,
  APPLE_LOGO_VIEWBOX,
  getAppleLogoRect,
} from "@/lib/macbook-logo";
import lidNormalsUrl from "@/assets/macbook/lid-normals.webp";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTexture,
  getFrameEncoder,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import shaderSource from "./macbook-shader.wgsl?raw";
import { buildLitShaderCode } from "./receiver-shadows";

export interface LitImage {
  kind: "lid" | "sticker";
  src: string;
}

export interface LitQuad {
  height: number;
  /** Height above the surface below, in local px. */
  lift: number;
  /** Room for the shadow around the image, in local px. */
  pad: number;
  width: number;
  x: number;
  y: number;
}

export interface MacbookFrame {
  /** Whether the lid draws its own z = 0 shadow (true when focused or plane unavailable). */
  drawDeskShadow: boolean;
  /** Canvas size in local (untransformed CSS) px. */
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  /** One per image, in the order the renderer was created with. */
  quads: LitQuad[];
  /** Lid top height above z = 0 in local px. */
  receiverZ: number;
  /** World-consistent StudioRig shifted into canvas-local px. */
  rig: LocalStudioRig;
  /** Canvas margin offset to shift container-local proxies into canvas space. */
  shadowOffset: number;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface MacbookRenderer {
  destroy: () => void;
  /** Settles when the GPU device goes away, e.g. after a driver reset. */
  lost: Promise<unknown>;
  render: (frame: MacbookFrame) => void;
  sizes: { height: number; width: number }[];
}

const GLOBALS_HEADER_FLOATS = 12;
const GLOBALS_CASTERS_OFFSET = GLOBALS_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const GLOBALS_FLOATS = GLOBALS_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
const QUAD_FLOATS = 20;
/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const BAKE_TEXTURE_USAGE = 0x14;
const MAX_LID_BAKE_SIZE = 1536;
/** Logo mask height in texels: sharp past 8 canvas px per local px. */
const LOGO_MASK_HEIGHT = 1024;
/** Clear texels around the logo so mip levels never clamp onto its edge. */
const LOGO_MASK_PAD = 16;

const loadBitmap = async (src: string) => {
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
const createLogoMask = async (device: GPUDevice) => {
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

const NO_RECT = [0, 0, 0, 0] as const;

/** The logo mask's box, its clear padding included, in canvas-local px. */
const getLogoMaskRect = (lid: LitQuad) => {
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

const createPaddedTexture = async (device: GPUDevice, src: string) => {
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

const getPipelines = cachePerDevice(async (gpu) => {
  const module = await compileShader(
    gpu.device,
    buildLitShaderCode(shaderSource)
  );
  const blend: GPUBlendComponent = {
    dstFactor: "one-minus-src-alpha",
    srcFactor: "one",
  };
  // Async, like createQuadPipeline: a sync compile stalls compositing.
  const [pipeline, bakePipeline] = await Promise.all([
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fs",
        module,
        targets: [
          { blend: { alpha: blend, color: blend }, format: gpu.format },
        ],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    }),
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fsBake",
        module,
        targets: [{ format: "rgba8unorm" }],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vsBake", module },
    }),
  ]);
  return {
    bakePipeline,
    pipeline,
    sampler: gpu.device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
    }),
  };
});

export const createMacbookRenderer = async (
  canvas: HTMLCanvasElement,
  images: LitImage[],
  signal: AbortSignal
): Promise<MacbookRenderer> => {
  const {
    gpu,
    value: { bakePipeline, pipeline, sampler },
  } = await getPipelines();
  if (signal.aborted) {
    signal.throwIfAborted();
  }

  const [logoMask, lidNormals, ...textures] = await Promise.all([
    createLogoMask(gpu.device),
    loadBitmap(lidNormalsUrl).then((bitmap) =>
      createMipmappedTexture(gpu.device, bitmap)
    ),
    ...images.map((image) => createPaddedTexture(gpu.device, image.src)),
  ]);
  if (signal.aborted) {
    logoMask.texture.destroy();
    lidNormals.destroy();
    for (const { texture } of textures) {
      texture.destroy();
    }
    signal.throwIfAborted();
  }
  const logoMaskView = logoMask.texture.createView();
  const lidNormalsView = lidNormals.createView();

  const blankTexture = gpu.device.createTexture({
    format: "rgba8unorm",
    size: [1, 1],
    usage: TEXTURE_USAGE,
  });
  const globalsBuffer = gpu.device.createBuffer({
    size: GLOBALS_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const globalsBindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer: globalsBuffer } },
      { binding: 1, resource: sampler },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  // The bake reads nothing from group 0 (its grain is procedural), so the
  // auto layout's group 0 is empty: binding the sampler there was invalid
  // and voided the whole frame's shared command buffer on every bake.
  const bakeGlobalsBindGroup = gpu.device.createBindGroup({
    entries: [],
    layout: bakePipeline.getBindGroupLayout(0),
  });

  const makeQuadBindGroup = (
    buffer: GPUBuffer,
    texture: GPUTexture,
    bakedView: GPUTextureView
  ) =>
    gpu.device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: bakedView },
        { binding: 3, resource: logoMaskView },
        { binding: 4, resource: lidNormalsView },
      ],
      layout: pipeline.getBindGroupLayout(1),
    });

  const blankView = blankTexture.createView();
  const quads = textures.map(({ texture }, index) => {
    const buffer = gpu.device.createBuffer({
      size: QUAD_FLOATS * 4,
      usage: UNIFORM_USAGE,
    });
    return {
      bakeBindGroup:
        images[index]?.kind === "lid"
          ? gpu.device.createBindGroup({
              entries: [{ binding: 0, resource: { buffer } }],
              layout: bakePipeline.getBindGroupLayout(1),
            })
          : null,
      bindGroup: makeQuadBindGroup(buffer, texture, blankView),
      buffer,
    };
  });

  // A canvas has one WebGPU context. Configure it only once nothing can
  // cancel this renderer, so an abandoned one (StrictMode remounts, a quick
  // lamp toggle) cannot unconfigure the context its successor uses.
  let context: GPUCanvasContext;
  try {
    context = configureCanvas(canvas, gpu);
  } catch (error) {
    globalsBuffer.destroy();
    blankTexture.destroy();
    logoMask.texture.destroy();
    lidNormals.destroy();
    for (const { texture } of textures) {
      texture.destroy();
    }
    for (const { buffer } of quads) {
      buffer.destroy();
    }
    throw error;
  }

  const globals = new Float32Array(GLOBALS_FLOATS);
  const quadData = new Float32Array(QUAD_FLOATS);
  const startTime = performance.now();
  const lidIndex = images.findIndex((image) => image.kind === "lid");
  let bakedLid: {
    height: number;
    quadHeight: number;
    quadWidth: number;
    quadX: number;
    quadY: number;
    texture: GPUTexture;
    width: number;
  } | null = null;

  const render = (frame: MacbookFrame) => {
    if (
      canvas.width !== frame.pixelWidth ||
      canvas.height !== frame.pixelHeight
    ) {
      canvas.width = frame.pixelWidth;
      canvas.height = frame.pixelHeight;
    }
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
    gpu.device.queue.writeBuffer(globalsBuffer, 0, globals);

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
      gpu.device.queue.writeBuffer(target.buffer, 0, quadData);
    }

    const view = context.getCurrentTexture().createView();
    const sharedEncoder = getFrameEncoder(gpu.device);
    const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

    if (lidIndex !== -1) {
      const lidQuad = frame.quads[lidIndex];
      const lidTexture = textures[lidIndex];
      const lidTarget = quads[lidIndex];
      if (lidQuad && lidTexture && lidTarget?.bakeBindGroup) {
        const bakeWidth = Math.max(
          1,
          Math.min(MAX_LID_BAKE_SIZE, Math.round(lidQuad.width * 2))
        );
        const bakeHeight = Math.max(
          1,
          Math.min(MAX_LID_BAKE_SIZE, Math.round(lidQuad.height * 2))
        );
        const needsBake =
          !bakedLid ||
          bakedLid.width !== bakeWidth ||
          bakedLid.height !== bakeHeight ||
          Math.abs(bakedLid.quadWidth - lidQuad.width) > 0.5 ||
          Math.abs(bakedLid.quadHeight - lidQuad.height) > 0.5 ||
          Math.abs(bakedLid.quadX - lidQuad.x) > 0.5 ||
          Math.abs(bakedLid.quadY - lidQuad.y) > 0.5;
        if (needsBake) {
          bakedLid?.texture.destroy();
          const bakedTexture = gpu.device.createTexture({
            format: "rgba8unorm",
            size: [bakeWidth, bakeHeight],
            usage: BAKE_TEXTURE_USAGE,
          });
          const bakedView = bakedTexture.createView();
          lidTarget.bindGroup = makeQuadBindGroup(
            lidTarget.buffer,
            lidTexture.texture,
            bakedView
          );
          const bakePass = encoder.beginRenderPass({
            colorAttachments: [
              {
                clearValue: { a: 0.5, b: 0, g: 127 / 255, r: 127 / 255 },
                loadOp: "clear",
                storeOp: "store",
                view: bakedView,
              },
            ],
          });
          bakePass.setPipeline(bakePipeline);
          bakePass.setBindGroup(0, bakeGlobalsBindGroup);
          bakePass.setBindGroup(1, lidTarget.bakeBindGroup);
          bakePass.draw(4);
          bakePass.end();
          bakedLid = {
            height: bakeHeight,
            quadHeight: lidQuad.height,
            quadWidth: lidQuad.width,
            quadX: lidQuad.x,
            quadY: lidQuad.y,
            texture: bakedTexture,
            width: bakeWidth,
          };
        }
      }
    }

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          clearValue: { a: 0, b: 0, g: 0, r: 0 },
          loadOp: "clear",
          storeOp: "store",
          view,
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, globalsBindGroup);
    for (const [index, quad] of frame.quads.entries()) {
      const image = images[index];
      const texture = textures[index];
      const target = quads[index];
      if (!(quad && image && texture && target)) {
        continue;
      }
      pass.setBindGroup(1, target.bindGroup);
      pass.draw(4);
    }
    pass.end();
    if (!sharedEncoder) {
      gpu.device.queue.submit([encoder.finish()]);
    }
  };

  return {
    destroy: () => {
      context.unconfigure();
      globalsBuffer.destroy();
      blankTexture.destroy();
      logoMask.texture.destroy();
      lidNormals.destroy();
      bakedLid?.texture.destroy();
      for (const { texture } of textures) {
        texture.destroy();
      }
      for (const { buffer } of quads) {
        buffer.destroy();
      }
    },
    lost: gpu.device.lost,
    render,
    sizes: textures.map(({ height, width }) => ({ height, width })),
  };
};
