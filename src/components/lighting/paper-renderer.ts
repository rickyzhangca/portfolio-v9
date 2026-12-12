import {
  configureCanvas,
  drawQuad,
  getFrameEncoder,
  UNIFORM_USAGE,
} from "./gpu";
import { getPaperResources, NEUTRAL_SLOPE } from "./paper-renderer-resources";
import type {
  PaperStage,
  PaperSurface,
  PaperTexture,
} from "./paper-renderer-types";
import { PAPER_FLOATS, packPaperFrame } from "./paper-renderer-uniforms";

export type {
  PaperFrame,
  PaperSurface,
  PaperTexture,
} from "./paper-renderer-types";

/** GPUTextureUsage.TEXTURE_BINDING | RENDER_ATTACHMENT */
const BAKE_TEXTURE_USAGE = 0x14;
const hasStaticTexture = (texture: PaperTexture) =>
  texture.pulp > 0 || texture.fibres > 0 || texture.wrinkles > 0;

/**
 * Prepares the canvases to draw one lit sheet: `canvas` shades the sheet,
 * and `glossCanvas`, for coated paper, lights it.
 * Contexts are configured only once nothing can cancel the attachment, so an
 * abandoned attempt (StrictMode remounts, a quick lamp toggle) never
 * unconfigures a successor's context.
 */
export const attachPaper = async (
  canvas: HTMLCanvasElement | null,
  glossCanvas: HTMLCanvasElement | null,
  signal: AbortSignal
): Promise<PaperSurface> => {
  const {
    gpu,
    value: { bakePipeline, dummyView, pipeline, sampler },
  } = await getPaperResources();
  signal.throwIfAborted();

  const createMainBindGroup = (buffer: GPUBuffer, reliefView: GPUTextureView) =>
    gpu.device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer } },
        { binding: 1, resource: reliefView },
        { binding: 2, resource: sampler },
      ],
      layout: pipeline.getBindGroupLayout(0),
    });

  const stages: PaperStage[] = [canvas, glossCanvas].flatMap(
    (target, stage) => {
      if (!target) {
        return [];
      }
      const buffer = gpu.device.createBuffer({
        size: PAPER_FLOATS * 4,
        usage: UNIFORM_USAGE,
      });
      return [
        {
          bakeBindGroup: null,
          bakedFibres: 0,
          bakedHeight: 0,
          bakedLocalHeight: 0,
          bakedLocalWidth: 0,
          bakedMargin: 0,
          bakedPulp: 0,
          bakedSeedX: 0,
          bakedSeedY: 0,
          bakedTexture: null,
          bakedWidth: 0,
          bakedWrinkles: 0,
          bindGroup: createMainBindGroup(buffer, dummyView),
          buffer,
          canvas: target,
          context: configureCanvas(target, gpu),
          stage,
        },
      ];
    }
  );
  const data = new Float32Array(PAPER_FLOATS);

  return {
    destroy: () => {
      for (const entry of stages) {
        entry.context.unconfigure();
        entry.buffer.destroy();
        entry.bakedTexture?.destroy();
        entry.bakedTexture = null;
      }
    },
    render: (frame) => {
      for (const entry of stages) {
        packPaperFrame(frame, entry.stage, data);
        gpu.device.queue.writeBuffer(entry.buffer, 0, data);

        if (entry.stage === 0 && hasStaticTexture(frame.texture)) {
          const needsBake =
            !entry.bakedTexture ||
            entry.bakedWidth !== frame.pixelWidth ||
            entry.bakedHeight !== frame.pixelHeight ||
            entry.bakedLocalWidth !== frame.width ||
            entry.bakedLocalHeight !== frame.height ||
            entry.bakedMargin !== frame.margin ||
            entry.bakedSeedX !== frame.seed.x ||
            entry.bakedSeedY !== frame.seed.y ||
            entry.bakedPulp !== frame.texture.pulp ||
            entry.bakedFibres !== frame.texture.fibres ||
            entry.bakedWrinkles !== frame.texture.wrinkles;
          if (needsBake) {
            entry.bakedTexture?.destroy();
            const bakedTexture = gpu.device.createTexture({
              format: "rgba8unorm",
              size: [frame.pixelWidth, frame.pixelHeight],
              usage: BAKE_TEXTURE_USAGE,
            });
            const bakedView = bakedTexture.createView();
            entry.bakedTexture = bakedTexture;
            entry.bakedWidth = frame.pixelWidth;
            entry.bakedHeight = frame.pixelHeight;
            entry.bakedLocalWidth = frame.width;
            entry.bakedLocalHeight = frame.height;
            entry.bakedMargin = frame.margin;
            entry.bakedSeedX = frame.seed.x;
            entry.bakedSeedY = frame.seed.y;
            entry.bakedPulp = frame.texture.pulp;
            entry.bakedFibres = frame.texture.fibres;
            entry.bakedWrinkles = frame.texture.wrinkles;
            entry.bakeBindGroup ??= gpu.device.createBindGroup({
              entries: [{ binding: 0, resource: { buffer: entry.buffer } }],
              layout: bakePipeline.getBindGroupLayout(0),
            });
            entry.bindGroup = createMainBindGroup(entry.buffer, bakedView);

            const sharedEncoder = getFrameEncoder(gpu.device);
            const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();
            const bakePass = encoder.beginRenderPass({
              colorAttachments: [
                {
                  clearValue: {
                    a: 1,
                    b: 0,
                    g: NEUTRAL_SLOPE,
                    r: NEUTRAL_SLOPE,
                  },
                  loadOp: "clear",
                  storeOp: "store",
                  view: bakedView,
                },
              ],
            });
            bakePass.setPipeline(bakePipeline);
            bakePass.setBindGroup(0, entry.bakeBindGroup);
            bakePass.draw(4);
            bakePass.end();
            if (!sharedEncoder) {
              gpu.device.queue.submit([encoder.finish()]);
            }
          }
        } else if (entry.bakedTexture) {
          entry.bakedTexture.destroy();
          entry.bakedTexture = null;
          entry.bakedWidth = 0;
          entry.bakedHeight = 0;
          entry.bakedLocalWidth = 0;
          entry.bakedLocalHeight = 0;
          entry.bindGroup = createMainBindGroup(entry.buffer, dummyView);
        }

        drawQuad(gpu, entry.canvas, entry.context, pipeline, entry.bindGroup, {
          height: frame.pixelHeight,
          width: frame.pixelWidth,
        });
      }
    },
  };
};
