import type { buildAsciiGlyphAtlas } from "@/lib/ascii-meadow";

export interface RenderTargets {
  asciiDrawBindGroup: GPUBindGroup;
  asciiReduceBindGroup: GPUBindGroup;
  blurHBindGroup: GPUBindGroup;
  blurVBindGroup: GPUBindGroup;
  cellCols: number;
  cellRows: number;
  cellTex: GPUTexture;
  cellView: GPUTextureView;
  cloudColTex: GPUTexture;
  cloudColView: GPUTextureView;
  cloudFlowTex: GPUTexture;
  cloudFlowView: GPUTextureView;
  cloudHeight: number;
  cloudPresentBindGroup: GPUBindGroup;
  cloudWidth: number;
  compositeBindGroup: GPUBindGroup;
  down1BindGroup: GPUBindGroup;
  down2BindGroup: GPUBindGroup;
  halfTex: GPUTexture;
  halfView: GPUTextureView;
  height: number;
  quarterTexA: GPUTexture;
  quarterTexB: GPUTexture;
  quarterViewA: GPUTextureView;
  quarterViewB: GPUTextureView;
  sceneTex: GPUTexture;
  sceneView: GPUTextureView;
  width: number;
}

export interface SharedMossGpu {
  anisoSampler: GPUSampler;
  asciiDrawLayout: GPUBindGroupLayout;
  asciiDrawPipeline: GPURenderPipeline;
  asciiReducePipeline: GPURenderPipeline;
  atlas: ReturnType<typeof buildAsciiGlyphAtlas>;
  atlasView: GPUTextureView;
  blankDark: GPUTexture;
  blurHPipeline: GPURenderPipeline;
  blurVPipeline: GPURenderPipeline;
  cloudDetailView: GPUTextureView;
  cloudPresentPipeline: GPURenderPipeline;
  cloudRaymarchLayout: GPUBindGroupLayout;
  cloudRaymarchPipeline: GPURenderPipeline;
  cloudVolView: GPUTextureView;
  compositePipeline: GPURenderPipeline;
  coversBuffer: GPUBuffer;
  device: GPUDevice;
  downsamplePipeline: GPURenderPipeline;
  format: GPUTextureFormat;
  generateMips: (texture: GPUTexture, levels: number) => void;
  ipadChassisTex: GPUTexture;
  ipadProLayout: GPUBindGroupLayout;
  ipadProPipeline: GPURenderPipeline;
  ipadTexReady: number;
  linSampler: GPUSampler;
  nearSampler: GPUSampler;
  oneTexFrameLayout: GPUBindGroupLayout;
  repeatSampler: GPUSampler;
  singleTexLayout: GPUBindGroupLayout;
  twoTexFrameLayout: GPUBindGroupLayout;
  wakeComputeLayout: GPUBindGroupLayout;
  wakePipeline: GPUComputePipeline;
}
