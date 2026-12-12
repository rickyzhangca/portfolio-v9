import type { PlaneRenderFrame } from "./plane-renderer-types";

/** 4 x 4 area-light ray-projected shadow atlas (`768 × 576` r8unorm). */
export const SHADOW_TILE_W = 192;
export const SHADOW_TILE_H = 144;
export const SHADOW_ATLAS_W = SHADOW_TILE_W * 4;
export const SHADOW_ATLAS_H = SHADOW_TILE_H * 4;

export interface PlanePassOptions {
  filteredShadowViews: GPUTextureView[];
  meshPipeline: GPURenderPipeline;
  shadowAtlasPipeline: GPURenderPipeline;
  shadowAtlasView: GPUTextureView;
  shadowDepthView: GPUTextureView;
  shadowFilterPipelines: GPURenderPipeline[];
  shadowPipeline: GPURenderPipeline;
  shadowReadBindGroup: GPUBindGroup;
  shadowReadBindGroups: GPUBindGroup[];
  vertexBuffer: GPUBuffer;
}

export const drawPlanePasses = (
  options: PlanePassOptions,
  encoder: GPUCommandEncoder,
  activeBindGroup: GPUBindGroup,
  frame: PlaneRenderFrame,
  vertexCount: number,
  context: GPUCanvasContext,
  msaaTexture: GPUTexture,
  depthTexture: GPUTexture
) => {
  const {
    filteredShadowViews,
    meshPipeline,
    shadowAtlasPipeline,
    shadowAtlasView,
    shadowDepthView,
    shadowFilterPipelines,
    shadowPipeline,
    shadowReadBindGroup,
    shadowReadBindGroups,
    vertexBuffer,
  } = options;
  // Pass 0: Project exact live 3D origami triangles into the 16-tile area-light shadow atlas.
  if (frame.shadowOpacity > 0.001 && vertexCount > 0) {
    const shadowPass = encoder.beginRenderPass({
      colorAttachments: [
        {
          clearValue: { a: 0, b: 0, g: 0, r: 0 },
          loadOp: "clear",
          storeOp: "store",
          view: shadowAtlasView,
        },
      ],
      depthStencilAttachment: {
        depthClearValue: 1.0,
        depthLoadOp: "clear",
        depthStoreOp: "discard",
        view: shadowDepthView,
      },
    });
    shadowPass.setPipeline(shadowAtlasPipeline);
    shadowPass.setBindGroup(0, activeBindGroup);
    shadowPass.setVertexBuffer(0, vertexBuffer);
    for (let i = 0; i < 16; i += 1) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x0 = col * SHADOW_TILE_W;
      const y0 = row * SHADOW_TILE_H;
      shadowPass.setViewport(x0, y0, SHADOW_TILE_W, SHADOW_TILE_H, 0, 1);
      shadowPass.setScissorRect(x0, y0, SHADOW_TILE_W, SHADOW_TILE_H);
      shadowPass.draw(vertexCount, 1, 0, i);
    }
    shadowPass.end();
    for (let i = 0; i < shadowFilterPipelines.length; i += 1) {
      const filterPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            loadOp: "clear",
            storeOp: "store",
            view: filteredShadowViews[i],
          },
        ],
      });
      filterPass.setPipeline(shadowFilterPipelines[i]);
      filterPass.setBindGroup(0, activeBindGroup);
      filterPass.setBindGroup(1, shadowReadBindGroups[i]);
      filterPass.draw(4);
      filterPass.end();
    }
  }

  // Pass 1 & 2: Composite filtered area-light shadow + 4x MSAA 3D origami mesh.
  const resolveView = context.getCurrentTexture().createView();
  const mainPass = encoder.beginRenderPass({
    colorAttachments: [
      {
        clearValue: { a: 0, b: 0, g: 0, r: 0 },
        loadOp: "clear",
        resolveTarget: resolveView,
        storeOp: "discard",
        view: msaaTexture.createView(),
      },
    ],
    depthStencilAttachment: {
      depthClearValue: 1.0,
      depthLoadOp: "clear",
      depthStoreOp: "discard",
      view: depthTexture.createView(),
    },
  });

  if (frame.shadowOpacity > 0.001 && vertexCount > 0) {
    mainPass.setPipeline(shadowPipeline);
    mainPass.setBindGroup(0, activeBindGroup);
    mainPass.setBindGroup(1, shadowReadBindGroup);
    mainPass.draw(4);
  }

  if (frame.bodyOpacity > 0.001 && vertexCount > 0) {
    mainPass.setPipeline(meshPipeline);
    mainPass.setBindGroup(0, activeBindGroup);
    mainPass.setBindGroup(1, shadowReadBindGroup);
    mainPass.setVertexBuffer(0, vertexBuffer);
    mainPass.draw(vertexCount);
  }

  mainPass.end();
};
