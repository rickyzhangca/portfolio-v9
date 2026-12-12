import type { SharedMossGpu } from "./moss-renderer-gpu-types";
import { emptySlot, syncSlot } from "./moss-renderer-media";
import type { MossSlideSource } from "./moss-renderer-types";

export const createMossScreen = (
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer
) => {
  const { device } = shared;
  const curSlot = emptySlot();
  const prevSlot = emptySlot();
  let curSource: MossSlideSource | null = null;
  let prevSource: MossSlideSource | null = null;
  let dirty = true;
  let ipadBindGroup: GPUBindGroup;
  const rebuild = (cloudView?: GPUTextureView) => {
    ipadBindGroup = device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: shared.ipadChassisTex.createView() },
        {
          binding: 2,
          resource: (curSlot.texture ?? shared.blankDark).createView(),
        },
        {
          binding: 3,
          resource: (
            prevSlot.texture ??
            curSlot.texture ??
            shared.blankDark
          ).createView(),
        },
        { binding: 4, resource: shared.anisoSampler },
        { binding: 5, resource: shared.linSampler },
        { binding: 6, resource: cloudView ?? shared.blankDark.createView() },
      ],
      layout: shared.ipadProLayout,
    });
    dirty = false;
  };
  rebuild();
  return {
    curSlot,
    prevSlot,
    get curSource() {
      return curSource;
    },
    destroy: () => {
      curSlot.texture?.destroy();
      prevSlot.texture?.destroy();
    },
    markDirty: () => {
      dirty = true;
    },
    setActiveMedia: (
      current: MossSlideSource,
      previous?: MossSlideSource | null
    ) => {
      curSource = current;
      prevSource = previous ?? null;
      dirty = true;
    },
    sync: (cloudView: GPUTextureView) => {
      if (syncSlot(device, shared.generateMips, curSlot, curSource)) {
        dirty = true;
      }
      if (syncSlot(device, shared.generateMips, prevSlot, prevSource)) {
        dirty = true;
      }
      if (dirty) {
        rebuild(cloudView);
      }
      return ipadBindGroup;
    },
  };
};
