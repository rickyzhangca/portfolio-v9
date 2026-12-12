import { subscribeLamp, wakeLamp } from "./desk-lamp";
import { setDeskShadowPlaneReady } from "./desk-proxies";
import { type EntranceMeta, TOTAL_FLOATS } from "./desk-shadow-plane-entrance";
import { createShadowPlaneUpdate } from "./desk-shadow-plane-update";
import shaderSource from "./desk-shadow-shader.wgsl?raw";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createQuadPipeline,
  UNIFORM_USAGE,
} from "./gpu";
import { cancelGpuDraw } from "./lit-surface";
import { STUDIO_RIG_WGSL } from "./studio-rig-wgsl";

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(
    gpu,
    await compileShader(gpu.device, `${STUDIO_RIG_WGSL}\n${shaderSource}`)
  )
);

/**
 * Runs the unified z = 0 bare-desk WebGPU shadow plane behind all cards.
 * Subscribes in the "late" phase so it reads the exact frame's finalized
 * `DeskProxy[]` snapshot and batches into the shared GPU submit.
 */
export const runDeskShadowPlane = (
  canvas: HTMLCanvasElement,
  getCameraScale: () => number,
  getCameraOrigin: () => { left: number; top: number } = () => ({
    left: 0,
    top: 0,
  }),
  onSettled?: () => void
) => {
  const abort = new AbortController();
  const owner = {};
  let unsubscribe: (() => void) | null = null;
  let cleanupGpu: (() => void) | null = null;

  const start = async () => {
    const { gpu, value: pipeline } = await getPipeline();
    if (abort.signal.aborted) {
      return;
    }
    const buffer = gpu.device.createBuffer({
      size: TOTAL_FLOATS * 4,
      usage: UNIFORM_USAGE,
    });
    const bindGroup = gpu.device.createBindGroup({
      entries: [{ binding: 0, resource: { buffer } }],
      layout: pipeline.getBindGroupLayout(0),
    });
    const context = configureCanvas(canvas, gpu);
    const data = new Float32Array(TOTAL_FLOATS);
    const metaCache = new WeakMap<Element, EntranceMeta>();
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const mountAt = performance.now();

    cleanupGpu = () => {
      setDeskShadowPlaneReady(false);
      context.unconfigure();
      buffer.destroy();
    };

    setDeskShadowPlaneReady(true);
    onSettled?.();

    unsubscribe = subscribeLamp(
      createShadowPlaneUpdate({
        abort,
        bindGroup,
        buffer,
        canvas,
        context,
        data,
        getCameraOrigin,
        getCameraScale,
        gpu,
        metaCache,
        mountAt,
        owner,
        pipeline,
        reducedMotion,
      }),
      "late"
    );

    wakeLamp();
  };

  start().catch((error: unknown) => {
    if (!abort.signal.aborted) {
      console.warn("Desk shadow plane unavailable", error);
      setDeskShadowPlaneReady(false);
      onSettled?.();
    }
  });

  return () => {
    abort.abort();
    cancelGpuDraw(owner);
    unsubscribe?.();
    cleanupGpu?.();
  };
};
