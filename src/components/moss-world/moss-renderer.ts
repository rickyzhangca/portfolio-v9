import { captureMossFrame } from "./moss-renderer-capture";
import { writeMossFrame } from "./moss-renderer-frame";
import { getSharedMossGpu } from "./moss-renderer-gpu";
import { renderCloudPass, renderScenePasses } from "./moss-renderer-passes";
import { createMossScreen } from "./moss-renderer-screen";
import type {
  MossRenderer,
  MossRendererOptions,
  MossRenderFrameState,
} from "./moss-renderer-types";
import { createMossViewport } from "./moss-renderer-viewport";
import { createWakeResources } from "./moss-renderer-wake";
import { FRAME } from "./moss-shaders";

export { warmMossRenderer } from "./moss-renderer-gpu";
export type {
  MossGlassLens,
  MossMeadowRipple,
  MossRenderer,
  MossRendererOptions,
  MossRenderFrameState,
  MossRenderMode,
  MossSlideSource,
  MossTransitionState,
} from "./moss-renderer-types";

export const createMossRenderer = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  options: MossRendererOptions = {}
): Promise<MossRenderer | null> => {
  if (typeof navigator === "undefined" || !navigator.gpu) {
    return null;
  }
  const owned: { destroy: () => void }[] = [];
  let destroyed = false;
  const own = <T extends { destroy: () => void }>(resource: T): T => {
    owned.push(resource);
    return resource;
  };

  try {
    const shared = await getSharedMossGpu();
    if (!shared || signal.aborted) {
      return null;
    }
    const {
      cloudDetailView,
      cloudRaymarchLayout,
      cloudVolView,
      device,
      format,
      repeatSampler,
      wakeComputeLayout,
    } = shared;

    const context = canvas.getContext(
      "webgpu"
    ) as unknown as GPUCanvasContext | null;
    if (!context) {
      return null;
    }
    context.configure({ alphaMode: "premultiplied", device, format });

    const {
      cloudRaymarchBindGroups,
      frameBuffer,
      frameData,
      wakeComputeBindGroups,
    } = createWakeResources({
      cloudDetailView,
      cloudRaymarchLayout,
      cloudVolView,
      device,
      own,
      repeatSampler,
      wakeComputeLayout,
    });

    let wakeParity: 0 | 1 = 0;

    const screen = createMossScreen(shared, frameBuffer);
    const viewport = createMossViewport(
      canvas,
      shared,
      frameBuffer,
      screen.markDirty
    );

    const render = (state: MossRenderFrameState) => {
      if (destroyed) {
        return;
      }
      const rt = viewport.ensure();
      const ipadBindGroup = screen.sync(rt.cloudColView);

      const f = frameData;
      const {
        ipadOpacity,
        isVolumetricMode,
        lens0Active,
        sceneBackingScale,
        skyProgress,
        tiltX,
        tiltY,
      } = writeMossFrame({
        cssHeight: viewport.cssHeight,
        cssWidth: viewport.cssWidth,
        curSlot: screen.curSlot,
        curSource: screen.curSource,
        dpr: viewport.dpr,
        f,
        prevSlot: screen.prevSlot,
        reduced: Boolean(options.reducedMotion),
        shared,
        state,
        targets: rt,
      });

      // Submit Pass 0 (Air Wake Compute) + Pass 1 (3D Volumetric Rolling Clouds MRT)
      device.queue.writeBuffer(frameBuffer, 0, f);
      const parity = wakeParity;
      wakeParity = parity === 0 ? 1 : 0;

      renderCloudPass({
        cloudBindGroup: cloudRaymarchBindGroups[parity],
        shared,
        targets: rt,
        wakeBindGroup: wakeComputeBindGroups[parity],
      });

      // Update viewport & scale to full Retina backing space for Passes 2-4!
      f[FRAME.viewportCam] = canvas.width;
      f[FRAME.viewportCam + 1] = canvas.height;
      f[FRAME.scaleTime] = sceneBackingScale;
      device.queue.writeBuffer(frameBuffer, 0, f, 0, 8);

      renderScenePasses({
        context,
        ipadBindGroup,
        ipadOpacity,
        isVolumetricMode,
        lens0Active,
        shared,
        skyProgress,
        targets: rt,
        tiltX,
        tiltY,
      });
    };

    const destroy = () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      viewport.destroy();
      screen.destroy();
      for (const resource of owned) {
        resource.destroy();
      }
      try {
        context.unconfigure();
      } catch {
        // Canvas may already be detached.
      }
    };

    viewport.resize(
      viewport.cssWidth,
      viewport.cssHeight,
      window.devicePixelRatio || 1
    );
    options.onAssetReady?.();

    return {
      animated: !options.reducedMotion,
      canvas,
      captureFrameBitmap: (state) =>
        captureMossFrame(canvas, state, render, destroyed),
      destroy,
      hitTestScreen: viewport.hitTestScreen,
      render,
      resize: viewport.resize,
      setActiveMedia: screen.setActiveMedia,
    };
  } catch {
    destroyed = true;
    for (const resource of owned) {
      resource.destroy();
    }
    return null;
  }
};
