import { FRAME_FLOATS, WAKE_GRID_H, WAKE_GRID_W } from "./moss-shaders";

const BUF_UNIFORM_COPY = 0x48;
const BUF_STORAGE_COPY = 0x88;

interface WakeOptions {
  cloudDetailView: GPUTextureView;
  cloudRaymarchLayout: GPUBindGroupLayout;
  cloudVolView: GPUTextureView;
  device: GPUDevice;
  own: <T extends { destroy: () => void }>(resource: T) => T;
  repeatSampler: GPUSampler;
  wakeComputeLayout: GPUBindGroupLayout;
}

export const createWakeResources = ({
  cloudDetailView,
  cloudRaymarchLayout,
  cloudVolView,
  device,
  own,
  repeatSampler,
  wakeComputeLayout,
}: WakeOptions) => {
  const wakeByteLength = WAKE_GRID_W * WAKE_GRID_H * 4 * 4;
  const wakeBufA = own(
    device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
  );
  const wakeBufB = own(
    device.createBuffer({ size: wakeByteLength, usage: BUF_STORAGE_COPY })
  );
  const frameBuffer = own(
    device.createBuffer({ size: FRAME_FLOATS * 4, usage: BUF_UNIFORM_COPY })
  );
  const frameData = new Float32Array(FRAME_FLOATS);
  const wakeComputeBindGroups: [GPUBindGroup, GPUBindGroup] = [
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: { buffer: wakeBufA } },
        { binding: 2, resource: { buffer: wakeBufB } },
      ],
      layout: wakeComputeLayout,
    }),
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: { buffer: wakeBufB } },
        { binding: 2, resource: { buffer: wakeBufA } },
      ],
      layout: wakeComputeLayout,
    }),
  ];
  const cloudRaymarchBindGroups: [GPUBindGroup, GPUBindGroup] = [
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: cloudVolView },
        { binding: 2, resource: { buffer: wakeBufB } },
        { binding: 3, resource: repeatSampler },
        { binding: 4, resource: cloudDetailView },
      ],
      layout: cloudRaymarchLayout,
    }),
    device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: frameBuffer } },
        { binding: 1, resource: cloudVolView },
        { binding: 2, resource: { buffer: wakeBufA } },
        { binding: 3, resource: repeatSampler },
        { binding: 4, resource: cloudDetailView },
      ],
      layout: cloudRaymarchLayout,
    }),
  ];
  return {
    cloudRaymarchBindGroups,
    frameBuffer,
    frameData,
    wakeComputeBindGroups,
  };
};
