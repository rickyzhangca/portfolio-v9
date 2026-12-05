import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import shaderSource from "./email-shader.wgsl?raw";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  getFrameEncoder,
  UNIFORM_USAGE,
} from "./gpu";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import { buildLitShaderCode } from "./receiver-shadows";

const EMAIL_HEADER_FLOATS = 24;
const EMAIL_CASTERS_OFFSET = EMAIL_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const EMAIL_FLOATS = EMAIL_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const CACHE_TEXTURE_USAGE = 0x14;

export interface EmailFrame {
  /** The button's box as the DOM draws it, in local px. */
  button: readonly [x: number, y: number, width: number, height: number];
  /** The button's height above the pill now, and at rest. */
  buttonHeight: number;
  buttonRest: number;
  /** Whether the shader draws the card's own z = 0 desk shadow. */
  drawDeskShadow: boolean;
  height: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  /** The canvas's margin around the card, in local px. */
  margin: number;
  /** The pill's thickness. */
  pillHeight: number;
  pixelHeight: number;
  pixelWidth: number;
  /** World-consistent StudioRig in surface-local px. */
  rig: LocalStudioRig;
  /** The screen, as the DOM lays it out, and how far it is set in. */
  screen: readonly [x: number, y: number, width: number, height: number];
  screenDepth: number;
  /** How brightly the screen glows: 0 at rest, 1 under the pointer. */
  screenGlow: number;
  shadows: readonly LocalShadowProxy[];
  width: number;
}

export interface EmailSurface {
  destroy: () => void;
  render: (frame: EmailFrame) => void;
}

const getPipelines = cachePerDevice(async (gpu) => {
  const module = await compileShader(
    gpu.device,
    buildLitShaderCode(shaderSource)
  );
  const blend: GPUBlendComponent = {
    dstFactor: "one-minus-src-alpha",
    srcFactor: "one",
  };
  const [externalPipeline, compositePipeline] = await Promise.all([
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fs",
        module,
        targets: [{ format: "rgba8unorm" }],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    }),
    gpu.device.createRenderPipelineAsync({
      fragment: {
        entryPoint: "fsComposite",
        module,
        targets: [
          { blend: { alpha: blend, color: blend }, format: gpu.format },
        ],
      },
      layout: "auto",
      primitive: { topology: "triangle-strip" },
      vertex: { entryPoint: "vs", module },
    }),
  ]);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
  });
  return { compositePipeline, externalPipeline, sampler };
});

/**
 * Prepares the canvas that draws the email card's body and its shadow.
 * Splits external ray-marched lighting (cached in `externalTex`, invalidated
 * only on lamp, button, or neighbor-proxy changes) from dynamic CRT phosphor
 * glow (`fsComposite`), so hovering the screen skips the 3D ray-marcher.
 */
export const attachEmail = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<EmailSurface> => {
  const {
    gpu,
    value: { compositePipeline, externalPipeline, sampler },
  } = await getPipelines();
  signal.throwIfAborted();

  const buffer = gpu.device.createBuffer({
    size: EMAIL_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const externalBindGroup = gpu.device.createBindGroup({
    entries: [{ binding: 0, resource: { buffer } }],
    layout: externalPipeline.getBindGroupLayout(0),
  });
  const compositeGlobalsGroup = gpu.device.createBindGroup({
    entries: [{ binding: 0, resource: { buffer } }],
    layout: compositePipeline.getBindGroupLayout(0),
  });
  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(EMAIL_FLOATS);

  let externalTex: GPUTexture | null = null;
  let externalView: GPUTextureView | null = null;
  let compositeTexGroup: GPUBindGroup | null = null;
  let cachedWidth = 0;
  let cachedHeight = 0;
  let lastExternalKey = "";

  return {
    destroy: () => {
      context.unconfigure();
      buffer.destroy();
      externalTex?.destroy();
      externalTex = null;
    },
    render: (frame) => {
      data.set([
        frame.width,
        frame.height,
        frame.intensity,
        frame.screenGlow,
        frame.light.x,
        frame.light.y,
        frame.light.z,
        frame.margin,
        ...frame.button,
        frame.pillHeight,
        frame.buttonHeight,
        frame.buttonRest,
        frame.screenDepth,
        ...frame.screen,
        frame.drawDeskShadow ? 1 : 0,
        0,
        0,
        0,
      ]);
      packStudioRig(frame.rig, data, EMAIL_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, EMAIL_CASTERS_OFFSET);
      gpu.device.queue.writeBuffer(buffer, 0, data);

      const resized =
        !externalTex ||
        cachedWidth !== frame.pixelWidth ||
        cachedHeight !== frame.pixelHeight;
      if (resized) {
        externalTex?.destroy();
        externalTex = gpu.device.createTexture({
          format: "rgba8unorm",
          size: [frame.pixelWidth, frame.pixelHeight],
          usage: CACHE_TEXTURE_USAGE,
        });
        externalView = externalTex.createView();
        compositeTexGroup = gpu.device.createBindGroup({
          entries: [
            { binding: 0, resource: externalView },
            { binding: 1, resource: sampler },
          ],
          layout: compositePipeline.getBindGroupLayout(1),
        });
        cachedWidth = frame.pixelWidth;
        cachedHeight = frame.pixelHeight;
        lastExternalKey = "";
      }

      let proxySig = "";
      for (const s of frame.shadows) {
        proxySig += `${Math.round(s.cx * 2)},${Math.round(s.cy * 2)},${Math.round(s.topZ * 2)},${Math.round(s.depthOpacity * 100)};`;
      }
      const { rig } = frame;
      const rigSig = `${rig.stripA.x.toFixed(1)},${rig.stripA.y.toFixed(1)},${rig.stripA.z.toFixed(1)}|${rig.stripB.x.toFixed(1)},${rig.stripB.y.toFixed(1)},${rig.stripB.z.toFixed(1)}|${rig.softboxDir.x.toFixed(3)},${rig.softboxDir.y.toFixed(3)},${rig.scale.toFixed(3)}`;
      const nocturneHoverSig =
        rig.nocturne > 0.001 ? frame.screenGlow.toFixed(3) : "0";
      const externalKey = `${frame.pixelWidth}x${frame.pixelHeight}|${frame.intensity.toFixed(3)}|${rig.nocturne.toFixed(3)},${rig.glow.toFixed(3)}|${rigSig}|${nocturneHoverSig}|${frame.light.x.toFixed(2)},${frame.light.y.toFixed(2)},${frame.light.z.toFixed(2)}|${frame.buttonHeight.toFixed(3)}|${frame.drawDeskShadow ? 1 : 0}|${proxySig}`;

      if (
        canvas.width !== frame.pixelWidth ||
        canvas.height !== frame.pixelHeight
      ) {
        canvas.width = frame.pixelWidth;
        canvas.height = frame.pixelHeight;
      }

      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

      if (externalKey !== lastExternalKey && externalView) {
        const extPass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: externalView,
            },
          ],
        });
        extPass.setPipeline(externalPipeline);
        extPass.setBindGroup(0, externalBindGroup);
        extPass.draw(4);
        extPass.end();
        lastExternalKey = externalKey;
      }

      if (compositeTexGroup) {
        const outPass = encoder.beginRenderPass({
          colorAttachments: [
            {
              clearValue: { a: 0, b: 0, g: 0, r: 0 },
              loadOp: "clear",
              storeOp: "store",
              view: context.getCurrentTexture().createView(),
            },
          ],
        });
        outPass.setPipeline(compositePipeline);
        outPass.setBindGroup(0, compositeGlobalsGroup);
        outPass.setBindGroup(1, compositeTexGroup);
        outPass.draw(4);
        outPass.end();
      }

      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
  };
};
