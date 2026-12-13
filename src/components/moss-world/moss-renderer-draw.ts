import { createMossCloudTimer } from "./moss-cloud-timer";
import { writeMossFrame } from "./moss-renderer-frame";
import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import { renderCloudPass, renderScenePasses } from "./moss-renderer-passes";
import type { createMossScreen } from "./moss-renderer-screen";
import type {
  MossRendererOptions,
  MossRenderFrameState,
} from "./moss-renderer-types";
import { createMossViewport } from "./moss-renderer-viewport";
import type { createWakeResources } from "./moss-renderer-wake";
import { FRAME } from "./moss-shaders";

interface DrawOptions {
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  options: MossRendererOptions;
  screen: ReturnType<typeof createMossScreen>;
  shared: SharedMossGpu;
  wake: ReturnType<typeof createWakeResources>;
}

const requestOnDemand = <T>(
  load: () => Promise<T>,
  warn: string,
  ready: () => void
) => {
  let value: T | null = null;
  let requested = false;
  return (needed: boolean) => {
    if (needed && !requested) {
      requested = true;
      load()
        .then((result) => {
          value = result;
          ready();
        })
        .catch((error: unknown) => console.warn(warn, error));
    }
    return needed ? value : null;
  };
};

export const createMossDraw = ({
  canvas,
  context,
  options,
  screen,
  shared,
  wake,
}: DrawOptions) => {
  const { device } = shared;
  const {
    cloudRaymarchBindGroups,
    frameBuffer,
    frameData: f,
    wakeComputeBindGroups,
  } = wake;
  const reduced = Boolean(options.reducedMotion);
  const timer = reduced ? null : createMossCloudTimer(device);
  let destroyed = false;
  const viewport = createMossViewport(canvas, shared, frameBuffer, () => {
    timer?.resetSamples();
    screen.markDirty();
  });
  const wakeFrame = () => {
    if (!destroyed) {
      options.onFrameNeeded?.();
    }
  };
  const getVolume = requestOnDemand(
    shared.getVolumePipelines,
    "Moss World could not prepare volumetric mode.",
    wakeFrame
  );
  const getFrost = requestOnDemand(
    shared.getBlurPipelines,
    "Moss World could not prepare frosted glass.",
    wakeFrame
  );
  let wakeParity: 0 | 1 = 0;
  let previousVolume = false;

  const render = (state: MossRenderFrameState, capture = false) => {
    if (destroyed) {
      return;
    }
    const volume = getVolume(state.renderMode === "flow");
    const isVolumetricMode = Boolean(volume);
    const flying = Boolean(state.flying);
    const rt = viewport.ensureCloud(flying ? 1 : (timer?.scale ?? 1));
    if (flying || isVolumetricMode !== previousVolume) {
      timer?.resetSamples();
    }
    previousVolume = isVolumetricMode;
    if (volume) {
      rt.discardAscii();
    }
    const presentation = volume ? { volume } : { ascii: rt.ensureAscii() };

    const scene = viewport.ensureScene();
    // The dock and Close soften what they bend with the frost blur, so it
    // runs only while either is on screen.
    const lensUp = (state.glassLenses ?? []).some(
      (lens) => lens !== null && lens.width > 1 && lens.height > 1
    );
    const frostPipelines = getFrost(
      lensUp && (state.transition?.skyProgress ?? 1) > 0.96
    );
    const frostTargets = viewport.blur(Boolean(frostPipelines));
    const frost =
      frostTargets && frostPipelines
        ? { pipelines: frostPipelines, targets: frostTargets }
        : null;
    const ipadBindGroup = screen.sync(rt.cloudColView);
    const frame = writeMossFrame({
      cssHeight: viewport.cssHeight,
      cssWidth: viewport.cssWidth,
      curSlot: screen.curSlot,
      curSource: screen.curSource,
      dpr: viewport.dpr,
      f,
      isVolumetricMode,
      prevSlot: screen.prevSlot,
      reduced,
      shared,
      state,
      targets: rt,
    });

    device.queue.writeBuffer(frameBuffer, 0, f);
    const parity = wakeParity;
    wakeParity = parity === 0 ? 1 : 0;
    renderCloudPass({
      cloudBindGroup: cloudRaymarchBindGroups[parity],
      presentation,
      sample: flying || capture ? undefined : timer?.begin(),
      shared,
      targets: rt,
      wakeBindGroup: wakeComputeBindGroups[parity],
    });

    // The scene and glyph grid keep their original resolution at every cloud tier.
    f[FRAME.viewportCam] = canvas.width;
    f[FRAME.viewportCam + 1] = canvas.height;
    f[FRAME.scaleTime] = frame.sceneBackingScale;
    device.queue.writeBuffer(frameBuffer, 0, f, 0, 8);
    renderScenePasses({
      context,
      frost,
      ipadBindGroup,
      ipadOpacity: frame.ipadOpacity,
      presentation,
      scene,
      shared,
      targets: rt,
      tiltX: frame.tiltX,
      tiltY: frame.tiltY,
    });
  };
  return {
    destroy() {
      destroyed = true;
      viewport.destroy();
      timer?.destroy();
    },
    render,
    viewport,
  };
};
