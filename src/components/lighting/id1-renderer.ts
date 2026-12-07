import chassisUrl from "@/assets/id1/id1-chassis.webp";
import keysUrl from "@/assets/id1/id1-keys.webp";
import mapsUrl from "@/assets/id1/id1-maps.webp?no-inline";
import prtUrl from "@/assets/id1/id1-prt.webp?no-inline";
import {
  ID1_BAKE_FRAME,
  ID1_COPY,
  ID1_LED,
  ID1_MAIL,
  ID1_PADDLES,
  ID1_RADIUS,
  ID1_SCREEN,
  ID1_THICKNESS,
} from "@/lib/id1";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTextureArray,
  createQuadPipeline,
  drawQuad,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import shaderSource from "./id1-shader.wgsl?raw";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

const ID1_HEADER_FLOATS = 40;
const ID1_CASTERS_OFFSET = ID1_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const ID1_FLOATS = ID1_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
/** `id1-prt.webp`: 4 x 4 grey tiles, a row per texture layer. */
const PRT_GRID = 4;

export interface Id1Frame {
  /** How far the copy button's face has dipped, in local px. */
  copyDip: number;
  /** Whether the shader draws the unit's own z = 0 desk shadow. */
  drawDeskShadow: boolean;
  /** How far the 3 paddles' free edges have dropped, in local px. */
  drops: readonly [number, number, number];
  /** The display brightening: 0 at rest, 1 under the pointer. */
  glow: number;
  height: number;
  intensity: number;
  /** The telemetry LED's brightness: 0 off, 0.52 steady hover, switch dip/blip up to 0.95, 1 flash. */
  led: number;
  light: { x: number; y: number; z: number };
  /** How far the TX-6 circular mail cap has depressed in 3D Z, in local px. */
  mailDip: number;
  /** The canvas's margin around the card, in local px. */
  margin: number;
  pixelHeight: number;
  pixelWidth: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface Id1Surface {
  destroy: () => void;
  render: (frame: Id1Frame) => void;
}

const fetchBitmap = async (src: string) => {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load ${src}`);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};

/** The chassis's and the movers' maps, stacked in the file, as two layers. */
const loadMaps = async (device: GPUDevice) => {
  const sheet = await fetchBitmap(mapsUrl);
  const height = sheet.height / 2;
  const layers = await Promise.all(
    [0, height].map((y) =>
      createImageBitmap(sheet, 0, y, sheet.width, height, {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      })
    )
  );
  sheet.close();
  return createMipmappedTextureArray(device, layers);
};

/** Cycles studio renders of both layers for path-traced bevel & cavity bounce. */
const loadStudio = async (device: GPUDevice) => {
  const layers = await Promise.all([
    fetchBitmap(chassisUrl),
    fetchBitmap(keysUrl),
  ]);
  return createMipmappedTextureArray(device, layers);
};

/** Each row of grey tiles becomes one RGBA layer. */
const loadPrt = async (device: GPUDevice) => {
  const sheet = await fetchBitmap(prtUrl);
  const canvas = new OffscreenCanvas(sheet.width, sheet.height);
  const context = canvas.getContext("2d");
  if (!context) {
    sheet.close();
    throw new Error("No 2D context for the ID-1 bake");
  }
  context.drawImage(sheet, 0, 0);
  sheet.close();
  const { data, width } = context.getImageData(
    0,
    0,
    canvas.width,
    canvas.height
  );
  const tileWidth = Math.floor(width / PRT_GRID);
  const tileHeight = Math.floor(canvas.height / PRT_GRID);
  const layerBytes = tileWidth * tileHeight * 4;
  const packed = new Uint8Array(layerBytes * PRT_GRID);
  for (let layer = 0; layer < PRT_GRID; layer += 1) {
    for (let y = 0; y < tileHeight; y += 1) {
      const row = (layer * tileHeight + y) * width;
      const out = layer * layerBytes + y * tileWidth * 4;
      for (let x = 0; x < tileWidth; x += 1) {
        for (let channel = 0; channel < 4; channel += 1) {
          packed[out + x * 4 + channel] =
            data[(row + channel * tileWidth + x) * 4] ?? 0;
        }
      }
    }
  }
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [tileWidth, tileHeight, PRT_GRID],
    usage: TEXTURE_USAGE,
  });
  device.queue.writeTexture(
    { texture },
    packed,
    { bytesPerRow: tileWidth * 4, rowsPerImage: tileHeight },
    [tileWidth, tileHeight, PRT_GRID]
  );
  return texture;
};

const getResources = cachePerDevice(async (gpu) => {
  const [pipeline, maps, prt, studio] = await Promise.all([
    compileShader(gpu.device, buildLitShaderCode(shaderSource)).then((module) =>
      createQuadPipeline(gpu, module)
    ),
    loadMaps(gpu.device),
    loadPrt(gpu.device),
    loadStudio(gpu.device),
  ]);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });
  return { maps, pipeline, prt, sampler, studio };
});

const COPY_CENTER = [
  ID1_COPY.x + ID1_COPY.size / 2,
  ID1_COPY.y + ID1_COPY.size / 2,
] as const;

/** Prepares the canvas that draws ID-1 and its shadow. */
export const attachId1 = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<Id1Surface> => {
  const { gpu, value } = await getResources();
  signal.throwIfAborted();
  const { maps, pipeline, prt, sampler, studio } = value;

  const buffer = gpu.device.createBuffer({
    size: ID1_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer } },
      { binding: 1, resource: maps.createView({ dimension: "2d-array" }) },
      { binding: 2, resource: prt.createView({ dimension: "2d-array" }) },
      { binding: 3, resource: sampler },
      { binding: 4, resource: studio.createView({ dimension: "2d-array" }) },
    ],
    layout: pipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(ID1_FLOATS);

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
    },
    render: (frame) => {
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.glow,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.margin,
        ID1_BAKE_FRAME.x,
        ID1_BAKE_FRAME.y,
        ID1_BAKE_FRAME.width,
        ID1_BAKE_FRAME.height,
        ...COPY_CENTER,
        ID1_COPY.size * 0.5,
        frame.copyDip,
        ID1_LED.x,
        ID1_LED.y,
        frame.led,
        frame.drawDeskShadow ? 1 : 0,
        ID1_PADDLES.x,
        ID1_PADDLES.y,
        ID1_PADDLES.width,
        ID1_PADDLES.width + ID1_PADDLES.slit,
        frame.drops[0],
        frame.drops[1],
        frame.drops[2],
        frame.mailDip,
        ID1_SCREEN.x,
        ID1_SCREEN.y,
        ID1_SCREEN.width,
        ID1_SCREEN.height,
        ID1_THICKNESS,
        ID1_RADIUS,
        ID1_SCREEN.radius,
        ID1_LED.size / 2,
        ID1_MAIL.cx,
        ID1_MAIL.cy,
        ID1_MAIL.holeRadius,
        ID1_MAIL.radius,
      ]);
      packStudioRig(frame.rig, data, ID1_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, ID1_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);
      drawQuad(gpu, canvas, context, pipeline, bindGroup, {
        height: frame.pixelHeight,
        width: frame.pixelWidth,
      });
    },
  };
};
