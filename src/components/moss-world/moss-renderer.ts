import { captureMossFrame } from "./moss-renderer-capture";
import { createMossDraw } from "./moss-renderer-draw";
import { getSharedMossGpu } from "./moss-renderer-gpu";
import { createMossScreen } from "./moss-renderer-screen";
import type { MossRenderer, MossRendererOptions } from "./moss-renderer-types";
import { createWakeResources } from "./moss-renderer-wake";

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

    const wake = createWakeResources({
      cloudDetailView,
      cloudRaymarchLayout,
      cloudVolView,
      device,
      own,
      repeatSampler,
      wakeComputeLayout,
    });

    const screen = createMossScreen(shared, wake.frameBuffer);
    const { viewport, render } = own(
      createMossDraw({ canvas, context, options, screen, shared, wake })
    );

    const destroy = () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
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
        captureMossFrame(
          canvas,
          state,
          (frame) => render(frame, true),
          destroyed
        ),
      destroy,
      hitTestScreen: viewport.hitTestScreen,
      render,
      resize: viewport.resize,
      setActiveMedia: screen.setActiveMedia,
    };
  } catch (error) {
    destroyed = true;
    for (const resource of owned) {
      resource.destroy();
    }
    console.warn("Moss World WebGPU renderer could not start.", error);
    return null;
  }
};
