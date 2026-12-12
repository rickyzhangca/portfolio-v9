import arrowheadMapsUrl from "@/assets/paper-plane/arrowhead-maps.webp?no-inline";
import arrowheadPrtUrl from "@/assets/paper-plane/arrowhead-prt.webp?no-inline";
import basicDartMapsUrl from "@/assets/paper-plane/basic-dart-maps.webp?no-inline";
import basicDartPrtUrl from "@/assets/paper-plane/basic-dart-prt.webp?no-inline";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import {
  ARROWHEAD_MESH,
  ARROWHEAD_MODEL,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  evaluateOrigamiMesh,
  getOrigamiModel,
  type OrigamiMesh,
  type PaperPlaneVariant,
  PLANE_CY,
  PLANE_WIDTH,
  type Vec2,
} from "@/lib/origami-plane";
import type { Mat3 } from "@/lib/plane-flight";
import {
  type LocalShadowProxy,
  packReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
} from "./desk-proxies";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createMipmappedTextureArray,
  TEXTURE_USAGE,
  UNIFORM_USAGE,
} from "./gpu";
import { getFrameEncoder } from "./gpu-frame";
import {
  type LocalStudioRig,
  packStudioRig,
  STUDIO_RIG_FLOATS,
} from "./lighting-rig";
import shaderSource from "./plane-mesh-shader.wgsl?raw";
import { buildLitShaderCode } from "./receiver-shadows";

const PLANE_HEADER_FLOATS = 32;
const PLANE_CASTERS_OFFSET = PLANE_HEADER_FLOATS + STUDIO_RIG_FLOATS;
const PLANE_FLOATS = PLANE_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

const VERTEX_FLOATS = 12;
const VERTEX_STRIDE = VERTEX_FLOATS * 4;
const MAX_VERTICES = 512;
const MSAA_SAMPLES = 4;

/** 4x supersampled unfolded sheet texture (`1224 × 1584`) for razor-sharp grid & handwriting. */
const SHEET_TEX_SCALE = 4;
const GRID_STEP_PX = 8.5;

/** 4 x 4 area-light ray-projected shadow atlas (`768 × 576` r8unorm). */
const SHADOW_TILE_W = 192;
const SHADOW_TILE_H = 144;
const SHADOW_ATLAS_W = SHADOW_TILE_W * 4;
const SHADOW_ATLAS_H = SHADOW_TILE_H * 4;

/**
 * Fixed physical placement of Ricky's handwritten `Side projects` on the single
 * shared 8.5 x 11 sheet, calibrated so that when folded into the default
 * Arrowhead (#58), it sits centered on Arrowhead's upper wing — and stays glued
 * to that exact physical patch of paper during unfold and across all variants!
 */
export const ARROWHEAD_INK_ANCHOR = {
  angleDeg: 16.5,
  cx: 164,
  cy: 77,
  height: 33.6,
  width: 96,
} as const;

const VARIANT_BAKE_URLS: Record<
  PaperPlaneVariant,
  { maps: string; prt: string }
> = {
  arrowhead: { maps: arrowheadMapsUrl, prt: arrowheadPrtUrl },
  "basic-dart": { maps: basicDartMapsUrl, prt: basicDartPrtUrl },
};

export interface PlaneRenderFrame {
  bodyOpacity: number;
  camera: { x: number; y: number; z: number };
  fadeShadowBorder: boolean;
  foldProgress: number;
  intensity: number;
  light: { x: number; y: number; z: number };
  pixelHeight: number;
  pixelWidth: number;
  planePos: { x: number; y: number; z: number };
  rig: LocalStudioRig;
  rotation: Mat3;
  scale: number;
  shadowMargin: number;
  shadowOpacity: number;
  shadows: readonly LocalShadowProxy[];
  variant: PaperPlaneVariant;
  viewport: { height: number; width: number; x: number; y: number };
}

export interface PaperPlaneSurface {
  destroy: () => void;
  render: (frame: PlaneRenderFrame) => void;
}

/** GPUBufferUsage.VERTEX (0x20) + COPY_DST (0x08). */
const VERTEX_BUFFER_USAGE = 0x28;
/** GPUTextureUsage.RENDER_ATTACHMENT (0x10). */
const RENDER_ATTACHMENT_USAGE = 0x10;
/** GPUTextureUsage.RENDER_ATTACHMENT (0x10) + TEXTURE_BINDING (0x04). */
const SHADOW_ATLAS_USAGE = 0x14;
/** GPUShaderStage.VERTEX (0x1) + FRAGMENT (0x2). */
const STAGE_VERTEX_FRAGMENT = 0x3;
const STAGE_FRAGMENT = 0x2;

const packMeshVertices = (mesh: OrigamiMesh, out: Float32Array): number => {
  const halfW = PLANE_WIDTH * 0.5;
  const count = Math.min(mesh.vertices.length, MAX_VERTICES);
  let offset = 0;
  for (let i = 0; i < count; i += 1) {
    const v = mesh.vertices[i];
    out[offset] = v.position[0] - halfW;
    out[offset + 1] = v.position[1] - PLANE_CY;
    out[offset + 2] = v.position[2];
    out[offset + 3] = v.normal[0];
    out[offset + 4] = v.normal[1];
    out[offset + 5] = v.normal[2];
    out[offset + 6] = v.uv[0];
    out[offset + 7] = v.uv[1];
    out[offset + 8] = v.faceSide;
    out[offset + 9] = v.ao;
    out[offset + 10] = v.edge;
    out[offset + 11] = 0;
    offset += VERTEX_FLOATS;
  }
  return count;
};

const computeTriangleAffine = (
  src: readonly [Vec2, Vec2, Vec2],
  dst: readonly [Vec2, Vec2, Vec2]
): readonly [number, number, number, number, number, number] => {
  const [s0, s1, s2] = src;
  const [d0, d1, d2] = dst;
  const sx1 = s1[0] - s0[0];
  const sy1 = s1[1] - s0[1];
  const sx2 = s2[0] - s0[0];
  const sy2 = s2[1] - s0[1];
  const det = sx1 * sy2 - sx2 * sy1;
  if (Math.abs(det) < 1e-6) {
    return [1, 0, 0, 1, 0, 0];
  }
  const dx1 = d1[0] - d0[0];
  const dy1 = d1[1] - d0[1];
  const dx2 = d2[0] - d0[0];
  const dy2 = d2[1] - d0[1];

  const a = (dx1 * sy2 - dx2 * sy1) / det;
  const c = (sx1 * dx2 - sx2 * dx1) / det;
  const b = (dy1 * sy2 - dy2 * sy1) / det;
  const d = (sx1 * dy2 - sx2 * dy1) / det;
  const e = d0[0] - a * s0[0] - c * s0[1];
  const f = d0[1] - b * s0[0] - d * s0[1];
  return [a, b, c, d, e, f];
};

/** Finds the affine mapping from Arrowhead's folded upper wing onto the flat sheet. */
const getArrowheadUpperWingAffine = (): readonly [
  number,
  number,
  number,
  number,
  number,
  number,
] => {
  let vertexIndex = 0;
  for (const panel of ARROWHEAD_MODEL.panels) {
    const triCount = panel.polygon.length - 2;
    const panelVerts = ARROWHEAD_MESH.vertices.slice(
      vertexIndex,
      vertexIndex + triCount * 3
    );
    vertexIndex += triCount * 3;
    const [firstVert] = panelVerts;
    if (!(firstVert && panel.isExposed)) {
      continue;
    }
    const minX = Math.min(...panelVerts.map((v) => v.position[0]));
    const minY = Math.min(...panelVerts.map((v) => v.position[1]));
    if (minX < 105 && minY < 45) {
      let vNose = firstVert;
      let vTip = firstVert;
      let vNotch = firstVert;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const v of panelVerts) {
        if (v.position[0] > vNose.position[0]) {
          vNose = v;
        }
        if (v.position[1] < vTip.position[1]) {
          vTip = v;
        }
        const score = v.position[1] - 0.35 * v.position[0];
        if (score > bestScore) {
          bestScore = score;
          vNotch = v;
        }
      }
      return computeTriangleAffine(
        [
          [vNose.position[0], vNose.position[1]],
          [vTip.position[0], vTip.position[1]],
          [vNotch.position[0], vNotch.position[1]],
        ],
        [
          [vNose.uv[0] * DART_SHEET_WIDTH, vNose.uv[1] * DART_SHEET_LENGTH],
          [vTip.uv[0] * DART_SHEET_WIDTH, vTip.uv[1] * DART_SHEET_LENGTH],
          [vNotch.uv[0] * DART_SHEET_WIDTH, vNotch.uv[1] * DART_SHEET_LENGTH],
        ]
      );
    }
  }
  return [1, 0, 0, 1, 0, 0];
};

const drawGraphPaperBase = (ctx: OffscreenCanvasRenderingContext2D) => {
  // Crisp bright natural white bond/graph paper (zero yellow cast!).
  ctx.fillStyle = "#fcfcfb";
  ctx.fillRect(0, 0, DART_SHEET_WIDTH, DART_SHEET_LENGTH);

  // Clean engineering graph grid in flat unfolded sheet space.
  ctx.strokeStyle = "rgba(92, 148, 212, 0.25)";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let x = GRID_STEP_PX * 0.5; x < DART_SHEET_WIDTH; x += GRID_STEP_PX) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, DART_SHEET_LENGTH);
  }
  for (let y = GRID_STEP_PX * 0.5; y < DART_SHEET_LENGTH; y += GRID_STEP_PX) {
    ctx.moveTo(0, y);
    ctx.lineTo(DART_SHEET_WIDTH, y);
  }
  ctx.stroke();

  // Subtle coral-red notebook margin rule running down the sheet.
  ctx.strokeStyle = "rgba(218, 112, 112, 0.24)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(34, DART_SHEET_LENGTH);
  ctx.stroke();

  // Neutral subtle paper fibre specks (never yellow/brown).
  let seed = 1_337_421;
  const next = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return seed / 4_294_967_296;
  };
  for (let i = 0; i < 800; i += 1) {
    const x = next() * DART_SHEET_WIDTH;
    const y = next() * DART_SHEET_LENGTH;
    const size = 0.3 + next() * 0.55;
    ctx.fillStyle =
      next() > 0.5 ? "rgba(148, 154, 164, 0.05)" : "rgba(255, 255, 255, 0.20)";
    ctx.fillRect(x, y, size * 1.4, size);
  }
};

const loadBitmap = async (url: string): Promise<ImageBitmap | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    return await createImageBitmap(await response.blob(), {
      colorSpaceConversion: "none",
    });
  } catch {
    return null;
  }
};

const createNeutralMapsTexture = (device: GPUDevice): GPUTexture => {
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, 2],
    usage: TEXTURE_USAGE,
  });
  const neutral = new Uint8Array([128, 128, 160, 255, 128, 128, 160, 255]);
  device.queue.writeTexture(
    { texture },
    neutral,
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 2]
  );
  return texture;
};

const createNeutralPrtTexture = (device: GPUDevice): GPUTexture => {
  const texture = device.createTexture({
    format: "rgba8unorm",
    size: [1, 1, 4],
    usage: TEXTURE_USAGE,
  });
  const neutral = new Uint8Array(16).fill(202);
  device.queue.writeTexture(
    { texture },
    neutral,
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 4]
  );
  return texture;
};

const loadBakedMapsTexture = async (
  device: GPUDevice,
  url: string
): Promise<GPUTexture> => {
  const sheet = await loadBitmap(url);
  if (!sheet) {
    return createNeutralMapsTexture(device);
  }
  try {
    const { height, width } = sheet;
    const layerHeight = Math.floor(height / 2);
    const makeLayer = (rowIndex: number) => {
      const canvas = new OffscreenCanvas(width, layerHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("No 2D context for paper plane maps");
      }
      ctx.drawImage(
        sheet,
        0,
        rowIndex * layerHeight,
        width,
        layerHeight,
        0,
        0,
        width,
        layerHeight
      );
      return createImageBitmap(canvas, { colorSpaceConversion: "none" });
    };
    const layers = await Promise.all([makeLayer(0), makeLayer(1)]);
    return await createMipmappedTextureArray(device, layers);
  } finally {
    sheet.close();
  }
};

const loadBakedPrtTexture = async (
  device: GPUDevice,
  url: string
): Promise<GPUTexture> => {
  const sheet = await loadBitmap(url);
  if (!sheet) {
    return createNeutralPrtTexture(device);
  }
  try {
    const PRT_GRID = 4;
    const canvas = new OffscreenCanvas(sheet.width, sheet.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No 2D context for paper plane PRT");
    }
    ctx.drawImage(sheet, 0, 0);
    const { data, width } = ctx.getImageData(0, 0, sheet.width, sheet.height);
    const tileW = Math.floor(width / PRT_GRID);
    const tileH = Math.floor(sheet.height / PRT_GRID);
    const layerBytes = tileW * tileH * 4;
    const packed = new Uint8Array(layerBytes * PRT_GRID);

    for (let layer = 0; layer < PRT_GRID; layer += 1) {
      const dstBase = layer * layerBytes;
      const srcRowBase = layer * tileH;
      for (let y = 0; y < tileH; y += 1) {
        const srcRow = (srcRowBase + y) * width;
        const dstRow = dstBase + y * tileW * 4;
        for (let x = 0; x < tileW; x += 1) {
          const d = dstRow + x * 4;
          packed[d] = data[(srcRow + x) * 4];
          packed[d + 1] = data[(srcRow + tileW + x) * 4];
          packed[d + 2] = data[(srcRow + tileW * 2 + x) * 4];
          packed[d + 3] = data[(srcRow + tileW * 3 + x) * 4];
        }
      }
    }

    const texture = device.createTexture({
      format: "rgba8unorm",
      size: [tileW, tileH, PRT_GRID],
      usage: TEXTURE_USAGE,
    });
    device.queue.writeTexture(
      { texture },
      packed,
      { bytesPerRow: tileW * 4, rowsPerImage: tileH },
      [tileW, tileH, PRT_GRID]
    );
    return texture;
  } finally {
    sheet.close();
  }
};

/**
 * Rasterizes ONE single physical 8.5 x 11 graph-paper sheet shared by all
 * variants. Ricky's `Side projects` handwriting is stamped once at its fixed
 * sheet coordinates (calibrated to Arrowhead's upper wing on Layer 0, with a
 * faint 14% reverse-side paper bleed-through on Layer 1) so the ink NEVER
 * teleports when unfolding or refolding into other variants!
 */
const rasterizeSharedSheet = async (): Promise<[ImageBitmap, ImageBitmap]> => {
  const width = DART_SHEET_WIDTH * SHEET_TEX_SCALE;
  const height = DART_SHEET_LENGTH * SHEET_TEX_SCALE;

  const frontCanvas = new OffscreenCanvas(width, height);
  const frontCtx = frontCanvas.getContext("2d");
  if (!frontCtx) {
    throw new Error("No 2D context for paper plane front texture");
  }
  frontCtx.scale(SHEET_TEX_SCALE, SHEET_TEX_SCALE);
  frontCtx.imageSmoothingQuality = "high";
  drawGraphPaperBase(frontCtx);

  const backCanvas = new OffscreenCanvas(width, height);
  const backCtx = backCanvas.getContext("2d");
  if (!backCtx) {
    throw new Error("No 2D context for paper plane back texture");
  }
  backCtx.scale(SHEET_TEX_SCALE, SHEET_TEX_SCALE);
  backCtx.imageSmoothingQuality = "high";
  drawGraphPaperBase(backCtx);

  const ink = await loadBitmap(sideProjectsInkUrl);
  if (ink) {
    try {
      const [a, b, c, d, e, f] = getArrowheadUpperWingAffine();
      const stampInk = (
        ctx: OffscreenCanvasRenderingContext2D,
        alpha: number
      ) => {
        ctx.save();
        ctx.transform(a, b, c, d, e, f);
        ctx.translate(ARROWHEAD_INK_ANCHOR.cx, ARROWHEAD_INK_ANCHOR.cy);
        ctx.rotate((ARROWHEAD_INK_ANCHOR.angleDeg * Math.PI) / 180);
        ctx.globalAlpha = alpha;
        ctx.drawImage(
          ink,
          -ARROWHEAD_INK_ANCHOR.width * 0.5,
          -ARROWHEAD_INK_ANCHOR.height * 0.5,
          ARROWHEAD_INK_ANCHOR.width,
          ARROWHEAD_INK_ANCHOR.height
        );
        ctx.restore();
      };
      // Layer 0 (front face): full ballpoint ink; Layer 1 (back face): subtle
      // reverse-side bleed-through when a flap folds upside down over the ink!
      stampInk(frontCtx, 0.92);
      stampInk(backCtx, 0.14);
    } finally {
      ink.close();
    }
  }

  const [frontBitmap, backBitmap] = await Promise.all([
    createImageBitmap(frontCanvas, {
      colorSpaceConversion: "none",
      premultiplyAlpha: "premultiply",
    }),
    createImageBitmap(backCanvas, {
      colorSpaceConversion: "none",
      premultiplyAlpha: "premultiply",
    }),
  ]);
  return [frontBitmap, backBitmap];
};

interface VariantBakeTextures {
  mapsTexture: GPUTexture;
  prtTexture: GPUTexture;
}

const getSharedResources = cachePerDevice(async (gpu) => {
  const loadBake = async (
    variant: PaperPlaneVariant
  ): Promise<VariantBakeTextures> => {
    const urls = VARIANT_BAKE_URLS[variant];
    const [mapsTexture, prtTexture] = await Promise.all([
      loadBakedMapsTexture(gpu.device, urls.maps),
      loadBakedPrtTexture(gpu.device, urls.prt),
    ]);
    return { mapsTexture, prtTexture };
  };

  const [module, sheetLayers, arrowheadBake, basicDartBake] = await Promise.all(
    [
      compileShader(gpu.device, buildLitShaderCode(shaderSource)),
      rasterizeSharedSheet(),
      loadBake("arrowhead"),
      loadBake("basic-dart"),
    ]
  );

  const sheetTexture = await createMipmappedTextureArray(
    gpu.device,
    sheetLayers
  );

  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });

  const group0Layout = gpu.device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        buffer: { type: "uniform" },
        visibility: STAGE_VERTEX_FRAGMENT,
      },
      {
        binding: 1,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 2,
        sampler: { type: "filtering" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 3,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
      {
        binding: 4,
        texture: { sampleType: "float", viewDimension: "2d-array" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });

  const group1Layout = gpu.device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        texture: { sampleType: "float", viewDimension: "2d" },
        visibility: STAGE_FRAGMENT,
      },
    ],
  });

  const shadowAtlasLayout = gpu.device.createPipelineLayout({
    bindGroupLayouts: [group0Layout],
  });
  const mainPipelineLayout = gpu.device.createPipelineLayout({
    bindGroupLayouts: [group0Layout, group1Layout],
  });
  const shadowFilterPipelines = await Promise.all(
    ["fsShadowFilterX", "fsShadowFilterY"].map((entryPoint) =>
      gpu.device.createRenderPipelineAsync({
        fragment: {
          entryPoint,
          module,
          targets: [{ format: "r16float" }],
        },
        layout: mainPipelineLayout,
        primitive: { topology: "triangle-strip" },
        vertex: { entryPoint: "vsShadow", module },
      })
    )
  );

  const vertexBufferLayout: GPUVertexBufferLayout = {
    arrayStride: VERTEX_STRIDE,
    attributes: [
      { format: "float32x3", offset: 0, shaderLocation: 0 },
      { format: "float32x3", offset: 12, shaderLocation: 1 },
      { format: "float32x2", offset: 24, shaderLocation: 2 },
      { format: "float32x4", offset: 32, shaderLocation: 3 },
    ],
  };

  const premultipliedBlend: GPUBlendState = {
    alpha: {
      dstFactor: "one-minus-src-alpha",
      operation: "add",
      srcFactor: "one",
    },
    color: {
      dstFactor: "one-minus-src-alpha",
      operation: "add",
      srcFactor: "one",
    },
  };

  const [shadowAtlasPipeline, shadowPipeline, meshPipeline] = await Promise.all(
    [
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsShadowAtlas",
          module,
          targets: [{ format: "r8unorm" }],
        },
        layout: shadowAtlasLayout,
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [vertexBufferLayout],
          entryPoint: "vsShadowAtlas",
          module,
        },
      }),
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "always",
          depthWriteEnabled: false,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsShadow",
          module,
          targets: [{ blend: premultipliedBlend, format: gpu.format }],
        },
        layout: mainPipelineLayout,
        multisample: { count: MSAA_SAMPLES },
        primitive: { topology: "triangle-strip" },
        vertex: { entryPoint: "vsShadow", module },
      }),
      gpu.device.createRenderPipelineAsync({
        depthStencil: {
          depthCompare: "less",
          depthWriteEnabled: true,
          format: "depth24plus",
        },
        fragment: {
          entryPoint: "fsMesh",
          module,
          targets: [{ blend: premultipliedBlend, format: gpu.format }],
        },
        layout: mainPipelineLayout,
        multisample: { count: MSAA_SAMPLES },
        primitive: { cullMode: "none", topology: "triangle-list" },
        vertex: {
          buffers: [vertexBufferLayout],
          entryPoint: "vsMesh",
          module,
        },
      }),
    ]
  );

  return {
    bakes: {
      arrowhead: arrowheadBake,
      "basic-dart": basicDartBake,
    } satisfies Record<PaperPlaneVariant, VariantBakeTextures>,
    group0Layout,
    group1Layout,
    meshPipeline,
    sampler,
    shadowAtlasPipeline,
    shadowFilterPipelines,
    shadowPipeline,
    sheetTexture,
  };
});

/**
 * Attaches a 4x MSAA depth-tested 3D WebGPU paper airplane renderer with an
 * exact 16-sample area-light 3D mesh shadow atlas to any canvas.
 */
export const attachPaperPlane = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<PaperPlaneSurface> => {
  const {
    gpu,
    value: {
      bakes,
      group0Layout,
      group1Layout,
      meshPipeline,
      sampler,
      shadowAtlasPipeline,
      shadowFilterPipelines,
      shadowPipeline,
      sheetTexture,
    },
  } = await getSharedResources();
  signal.throwIfAborted();

  const vertexScratch = new Float32Array(MAX_VERTICES * VERTEX_FLOATS);
  const vertexBuffer = gpu.device.createBuffer({
    size: vertexScratch.byteLength,
    usage: VERTEX_BUFFER_USAGE,
  });

  const uniformBuffer = gpu.device.createBuffer({
    size: PLANE_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });

  // Dedicated per-surface shadow atlas so two active canvases in one batched
  // frame encoder never overwrite each other's shadow map.
  const shadowAtlasTexture = gpu.device.createTexture({
    format: "r8unorm",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: SHADOW_ATLAS_USAGE,
  });
  const shadowDepthTexture = gpu.device.createTexture({
    format: "depth24plus",
    size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
    usage: RENDER_ATTACHMENT_USAGE,
  });
  const shadowAtlasView = shadowAtlasTexture.createView();
  const shadowDepthView = shadowDepthTexture.createView();

  const filteredShadowTextures = shadowFilterPipelines.map(() =>
    gpu.device.createTexture({
      format: "r16float",
      size: [SHADOW_ATLAS_W, SHADOW_ATLAS_H],
      usage: SHADOW_ATLAS_USAGE,
    })
  );
  const filteredShadowViews = filteredShadowTextures.map((texture) =>
    texture.createView()
  );
  const shadowReadBindGroups = [shadowAtlasView, ...filteredShadowViews].map(
    (view) =>
      gpu.device.createBindGroup({
        entries: [{ binding: 0, resource: view }],
        layout: group1Layout,
      })
  );
  const [, , shadowReadBindGroup] = shadowReadBindGroups;

  const sheetArrayView = sheetTexture.createView({ dimension: "2d-array" });
  const makeGroup0 = (bake: VariantBakeTextures) =>
    gpu.device.createBindGroup({
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: sheetArrayView },
        { binding: 2, resource: sampler },
        {
          binding: 3,
          resource: bake.mapsTexture.createView({ dimension: "2d-array" }),
        },
        {
          binding: 4,
          resource: bake.prtTexture.createView({ dimension: "2d-array" }),
        },
      ],
      layout: group0Layout,
    });

  const bindGroups: Record<PaperPlaneVariant, GPUBindGroup> = {
    arrowhead: makeGroup0(bakes.arrowhead),
    "basic-dart": makeGroup0(bakes["basic-dart"]),
  };

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(PLANE_FLOATS);

  let lastVariant: PaperPlaneVariant | null = null;
  let lastFold = -1;
  let vertexCount = 0;

  let msaaTexture: GPUTexture | null = null;
  let depthTexture: GPUTexture | null = null;
  let attachW = 0;
  let attachH = 0;

  const ensureAttachments = (width: number, height: number) => {
    if (
      msaaTexture &&
      depthTexture &&
      attachW === width &&
      attachH === height
    ) {
      return;
    }
    msaaTexture?.destroy();
    depthTexture?.destroy();
    msaaTexture = gpu.device.createTexture({
      format: gpu.format,
      sampleCount: MSAA_SAMPLES,
      size: [width, height],
      usage: RENDER_ATTACHMENT_USAGE,
    });
    depthTexture = gpu.device.createTexture({
      format: "depth24plus",
      sampleCount: MSAA_SAMPLES,
      size: [width, height],
      usage: RENDER_ATTACHMENT_USAGE,
    });
    attachW = width;
    attachH = height;
  };

  return {
    destroy: () => {
      context.unconfigure();
      msaaTexture?.destroy();
      depthTexture?.destroy();
      shadowAtlasTexture.destroy();
      for (const texture of filteredShadowTextures) {
        texture.destroy();
      }
      shadowDepthTexture.destroy();
      vertexBuffer.destroy();
      uniformBuffer.destroy();
    },
    render: (frame) => {
      const pw = Math.max(1, Math.round(frame.pixelWidth));
      const ph = Math.max(1, Math.round(frame.pixelHeight));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ensureAttachments(pw, ph);
      if (!(msaaTexture && depthTexture)) {
        return;
      }

      const foldProgress = Math.min(1, Math.max(0, frame.foldProgress));
      if (
        frame.variant !== lastVariant ||
        Math.abs(foldProgress - lastFold) > 1e-4
      ) {
        lastVariant = frame.variant;
        lastFold = foldProgress;
        const mesh = evaluateOrigamiMesh(
          getOrigamiModel(frame.variant),
          foldProgress
        );
        vertexCount = packMeshVertices(mesh, vertexScratch);
        gpu.device.queue.writeBuffer(
          vertexBuffer,
          0,
          vertexScratch.buffer,
          vertexScratch.byteOffset,
          vertexCount * VERTEX_STRIDE
        );
      }

      const { rotation } = frame;
      data[0] = frame.viewport.x;
      data[1] = frame.viewport.y;
      data[2] = frame.viewport.width;
      data[3] = frame.viewport.height;

      data[4] = frame.camera.x;
      data[5] = frame.camera.y;
      data[6] = frame.camera.z;
      data[7] = frame.scale;

      data[8] = frame.planePos.x;
      data[9] = frame.planePos.y;
      data[10] = frame.planePos.z;
      data[11] = frame.intensity;

      data[12] = frame.light.x;
      data[13] = frame.light.y;
      data[14] = frame.light.z;
      data[15] = frame.shadowMargin;

      data[16] = frame.bodyOpacity;
      data[17] = frame.shadowOpacity;
      data[18] = frame.fadeShadowBorder ? 1 : 0;
      data[19] = foldProgress;

      data[20] = rotation[0];
      data[21] = rotation[1];
      data[22] = rotation[2];
      let maxShadowHeight = 0;
      for (let i = 0; i < vertexCount; i += 1) {
        const offset = i * VERTEX_FLOATS;
        const height =
          frame.planePos.z +
          frame.scale *
            (rotation[6] * vertexScratch[offset] +
              rotation[7] * vertexScratch[offset + 1] +
              rotation[8] * vertexScratch[offset + 2]);
        maxShadowHeight = Math.max(maxShadowHeight, height);
      }
      data[23] = maxShadowHeight;

      data[24] = rotation[3];
      data[25] = rotation[4];
      data[26] = rotation[5];
      data[27] = 0;

      data[28] = rotation[6];
      data[29] = rotation[7];
      data[30] = rotation[8];
      data[31] = 0;

      packStudioRig(frame.rig, data, PLANE_HEADER_FLOATS);
      packReceiverProxies(frame.shadows, data, PLANE_CASTERS_OFFSET);

      gpu.device.queue.writeBuffer(uniformBuffer, 0, data);

      const activeBindGroup = bindGroups[frame.variant];
      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();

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
      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
  };
};
