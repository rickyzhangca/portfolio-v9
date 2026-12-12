const STAGE_FRAGMENT = 0x2;
const STAGE_VF = 0x3;
const STAGE_COMPUTE = 0x4;

export const createMossLayouts = (device: GPUDevice) => {
  const cloudNoiseLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        storageTexture: {
          access: "write-only",
          format: "rgba8unorm",
          viewDimension: "3d",
        },
        visibility: STAGE_COMPUTE,
      },
    ],
  });
  const wakeComputeLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        buffer: { type: "uniform" },
        visibility: STAGE_COMPUTE,
      },
      {
        binding: 1,
        buffer: { type: "read-only-storage" },
        visibility: STAGE_COMPUTE,
      },
      {
        binding: 2,
        buffer: { type: "storage" },
        visibility: STAGE_COMPUTE,
      },
    ],
  });
  const cloudRaymarchLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: STAGE_VF },
      {
        binding: 1,
        texture: { viewDimension: "3d" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 2,
        buffer: { type: "read-only-storage" },
        visibility: STAGE_FRAGMENT,
      },
      { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
      {
        binding: 4,
        texture: { viewDimension: "3d" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });
  const oneTexFrameLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: STAGE_VF },
      { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 2, sampler: {}, visibility: STAGE_FRAGMENT },
    ],
  });
  const twoTexFrameLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: STAGE_VF },
      { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 3, sampler: {}, visibility: STAGE_FRAGMENT },
    ],
  });
  const asciiDrawLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: STAGE_VF },
      { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
      {
        binding: 3,
        buffer: { type: "read-only-storage" },
        visibility: STAGE_FRAGMENT,
      },
      { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
    ],
  });
  const ipadProLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, buffer: {}, visibility: STAGE_VF },
      { binding: 1, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 2, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 3, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 4, sampler: {}, visibility: STAGE_FRAGMENT },
      { binding: 5, sampler: {}, visibility: STAGE_FRAGMENT },
      { binding: 6, texture: {}, visibility: STAGE_FRAGMENT },
    ],
  });
  const singleTexLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, texture: {}, visibility: STAGE_FRAGMENT },
      { binding: 1, sampler: {}, visibility: STAGE_FRAGMENT },
    ],
  });
  const twoTexFramePipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [twoTexFrameLayout],
  });
  const oneTexFramePipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [oneTexFrameLayout],
  });
  const cloudNoisePipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [cloudNoiseLayout],
  });
  return {
    asciiDrawLayout,
    cloudNoiseLayout,
    cloudNoisePipelineLayout,
    cloudRaymarchLayout,
    ipadProLayout,
    oneTexFrameLayout,
    oneTexFramePipelineLayout,
    singleTexLayout,
    twoTexFrameLayout,
    twoTexFramePipelineLayout,
    wakeComputeLayout,
  };
};
