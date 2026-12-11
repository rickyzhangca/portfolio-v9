import basicDartMapsUrl from "@/assets/paper-plane/basic-dart-maps.webp?no-inline";
import basicDartPrtUrl from "@/assets/paper-plane/basic-dart-prt.webp?no-inline";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import {
  BASIC_DART_MESH,
  BASIC_DART_MODEL,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  evaluateOrigamiMesh,
  type OrigamiMesh,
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

/** 12 floats (48 bytes) per 3D origami vertex: pos(3), normal(3), uv(2), meta(4). */
const VERTEX_FLOATS = 12;
const VERTEX_STRIDE = VERTEX_FLOATS * 4;
const MSAA_SAMPLES = 4;
/** 4x supersampled unfolded sheet texture (`816 × 1056`) for crisp graph lines & ink. */
const SHEET_TEX_SCALE = 4;
const GRID_STEP_PX = 6.5;

/** Placement of Ricky's handwritten `Side projects` on the folded upper wing (`L-wing-top`). */
export const PLANE_INK_PLACEMENT = {
  angleDeg: 9.8,
  cx: 118,
  cy: 42.5,
  height: 34.3,
  width: 98,
} as const;

export interface PlaneRenderFrame {
  /** Body opacity (0..1). */
  bodyOpacity: number;
  /** Eye position in canvas world px (`z` is perspective distance, typically 1000). */
  camera: { x: number; y: number; z: number };
  /** True for the small card canvas so shadow gently fades near canvas edge. */
  fadeShadowBorder: boolean;
  /** Desk lamp warmup intensity (0..1). */
  intensity: number;
  /** Lamp position in canvas world px. */
  light: { x: number; y: number; z: number };
  /** Canvas backing pixel dimensions. */
  pixelHeight: number;
  pixelWidth: number;
  /** Plane pivot position in canvas world px (`z` is altitude above z = 0 desk). */
  planePos: { x: number; y: number; z: number };
  /** World-consistent StudioRig in canvas world px. */
  rig: LocalStudioRig;
  /** 3x3 local-to-world rotation matrix (yaw, pitch, roll). */
  rotation: Mat3;
  /** Uniform model scale (1 on local card canvas, cameraZoom on full viewport). */
  scale: number;
  /** Maximum shadow reach clamp (> 0 for local card canvas, 0 for full viewport). */
  shadowMargin: number;
  /** Desk shadow opacity multiplier (0..1). */
  shadowOpacity: number;
  /** Overlapping neighbor casters (empty during full-viewport flight). */
  shadows: readonly LocalShadowProxy[];
  /** Canvas world-space viewport box `{ x, y, width, height }`. */
  viewport: { height: number; width: number; x: number; y: number };
}

export interface PaperPlaneSurface {
  destroy: () => void;
  render: (frame: PlaneRenderFrame) => void;
  updateFold: (foldProgress: number) => void;
}

/** GPUBufferUsage.VERTEX (0x20) + COPY_DST (0x08). */
const VERTEX_BUFFER_USAGE = 0x28;
/** GPUTextureUsage.RENDER_ATTACHMENT (0x10). */
const RENDER_ATTACHMENT_USAGE = 0x10;
/** GPUShaderStage.VERTEX (0x1) + FRAGMENT (0x2). */
const STAGE_VERTEX_FRAGMENT = 0x3;
const STAGE_FRAGMENT = 0x2;

const packMeshVertices = (mesh: OrigamiMesh): Float32Array => {
  const halfW = PLANE_WIDTH * 0.5;
  const out = new Float32Array(mesh.vertices.length * VERTEX_FLOATS);
  let offset = 0;
  for (const v of mesh.vertices) {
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
  return out;
};

/**
 * Computes the exact 2D affine matrix `[a, b, c, d, e, f]` (Canvas2D
 * `transform` convention) mapping triangle `src` -> triangle `dst`.
 */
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

/** Finds 3 widely-spaced folded XY & sheet UV vertices of `L-wing-top`. */
const getUpperTopFlapTriangle = (): {
  folded: readonly [Vec2, Vec2, Vec2];
  sheetPx: readonly [Vec2, Vec2, Vec2];
} => {
  let vertexIndex = 0;
  for (const panel of BASIC_DART_MODEL.panels) {
    const triCount = panel.polygon.length - 2;
    if (panel.id === "L-wing-top") {
      // Collect unique panel vertices and pick nose-most, tail-most, and tip-most
      // so the affine inverse-fold solve is maximally well-conditioned.
      const panelVerts = BASIC_DART_MESH.vertices.slice(
        vertexIndex,
        vertexIndex + triCount * 3
      );
      const [firstVert] = panelVerts;
      let vNose = firstVert;
      let vTip = firstVert;
      let vNotch = firstVert;
      for (const v of panelVerts) {
        if (v.position[0] > vNose.position[0]) {
          vNose = v;
        }
        if (v.position[1] < vTip.position[1]) {
          vTip = v;
        }
        if (
          v.position[1] > vNotch.position[1] - 1 &&
          v.position[0] < vNotch.position[0]
        ) {
          vNotch = v;
        }
      }
      // Fallback if vNotch didn't move: pick vertex with max (y - 0.3 * x).
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const v of panelVerts) {
        const score = v.position[1] - 0.3 * v.position[0];
        if (score > bestScore) {
          bestScore = score;
          vNotch = v;
        }
      }
      return {
        folded: [
          [vNose.position[0], vNose.position[1]],
          [vTip.position[0], vTip.position[1]],
          [vNotch.position[0], vNotch.position[1]],
        ],
        sheetPx: [
          [vNose.uv[0] * DART_SHEET_WIDTH, vNose.uv[1] * DART_SHEET_LENGTH],
          [vTip.uv[0] * DART_SHEET_WIDTH, vTip.uv[1] * DART_SHEET_LENGTH],
          [vNotch.uv[0] * DART_SHEET_WIDTH, vNotch.uv[1] * DART_SHEET_LENGTH],
        ],
      };
    }
    vertexIndex += triCount * 3;
  }
  return {
    folded: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
    sheetPx: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  };
};

const drawGraphPaperBase = (ctx: OffscreenCanvasRenderingContext2D) => {
  // Warm uncoated notebook stock (slightly softer ivory so direct desk-lamp
  // light never blows the paper or blue grid out to clipped pure white).
  ctx.fillStyle = "#f5f1e7";
  ctx.fillRect(0, 0, DART_SHEET_WIDTH, DART_SHEET_LENGTH);

  // Double-sided engineering graph grid in flat unfolded sheet space:
  // folding the sheet in 3D automatically mirrors the grid across every crease.
  ctx.strokeStyle = "rgba(102, 150, 200, 0.28)";
  ctx.lineWidth = 0.55;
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
  ctx.strokeStyle = "rgba(214, 118, 110, 0.28)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(24, 0);
  ctx.lineTo(24, DART_SHEET_LENGTH);
  ctx.stroke();

  // Deterministic subtle paper pulp specks so the stock reads tactile, not flat.
  let seed = 1_337_421;
  const next = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return seed / 4_294_967_296;
  };
  for (let i = 0; i < 650; i += 1) {
    const x = next() * DART_SHEET_WIDTH;
    const y = next() * DART_SHEET_LENGTH;
    const size = 0.25 + next() * 0.5;
    ctx.fillStyle =
      next() > 0.5 ? "rgba(162, 152, 134, 0.08)" : "rgba(255, 253, 248, 0.14)";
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

const loadInkBitmap = (): Promise<ImageBitmap | null> =>
  loadBitmap(sideProjectsInkUrl);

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
  // sqrt(0.85 / 1.35) * 255 ≈ 202 neutral open-sky clay irradiance.
  const neutral = new Uint8Array(16).fill(202);
  device.queue.writeTexture(
    { texture },
    neutral,
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 4]
  );
  return texture;
};

/**
 * Splits `basic-dart-maps.webp` (front stacked above back) into a 2-layer
 * mipmapped RGBA texture array (RG = tangent camber/crease slope, B = optical
 * density, A = Cycles baked AO).
 */
const loadBakedMapsTexture = async (device: GPUDevice): Promise<GPUTexture> => {
  const sheet = await loadBitmap(basicDartMapsUrl);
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

/**
 * Unpacks `basic-dart-prt.webp` (4 × 4 grayscale tiles: rows 0–1 front, rows
 * 2–3 back) into a 4-layer RGBA texture array matching `id1-renderer.ts`.
 */
const loadBakedPrtTexture = async (device: GPUDevice): Promise<GPUTexture> => {
  const sheet = await loadBitmap(basicDartPrtUrl);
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
 * Rasterizes the 2-layer unfolded graph-paper sheet:
 *   - Layer 0: front side (pure graph paper)
 *   - Layer 1: back side (graph paper + Ricky's handwritten `Side projects`
 *     mapped via exact inverse-fold affine transform onto `L-wing-top`).
 */
const rasterizeSheetLayers = async (): Promise<[ImageBitmap, ImageBitmap]> => {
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

  // Stamp Ricky's real handwriting onto `L-wing-top`'s exact unfolded UV region.
  const ink = await loadInkBitmap();
  if (ink) {
    try {
      const { folded, sheetPx } = getUpperTopFlapTriangle();
      const [a, b, c, d, e, f] = computeTriangleAffine(folded, sheetPx);
      backCtx.save();
      backCtx.beginPath();
      backCtx.moveTo(sheetPx[0][0], sheetPx[0][1]);
      backCtx.lineTo(sheetPx[1][0], sheetPx[1][1]);
      backCtx.lineTo(sheetPx[2][0], sheetPx[2][1]);
      backCtx.closePath();
      backCtx.clip();

      backCtx.transform(a, b, c, d, e, f);
      backCtx.translate(PLANE_INK_PLACEMENT.cx, PLANE_INK_PLACEMENT.cy);
      backCtx.rotate((PLANE_INK_PLACEMENT.angleDeg * Math.PI) / 180);
      backCtx.globalAlpha = 0.92;
      backCtx.drawImage(
        ink,
        -PLANE_INK_PLACEMENT.width * 0.5,
        -PLANE_INK_PLACEMENT.height * 0.5,
        PLANE_INK_PLACEMENT.width,
        PLANE_INK_PLACEMENT.height
      );
      backCtx.restore();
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

const getSharedResources = cachePerDevice(async (gpu) => {
  const [module, layers, mapsTexture, prtTexture] = await Promise.all([
    compileShader(gpu.device, buildLitShaderCode(shaderSource)),
    rasterizeSheetLayers(),
    loadBakedMapsTexture(gpu.device),
    loadBakedPrtTexture(gpu.device),
  ]);
  const sheetTexture = await createMipmappedTextureArray(gpu.device, layers);
  const sampler = gpu.device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
  });

  const bindGroupLayout = gpu.device.createBindGroupLayout({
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
  const pipelineLayout = gpu.device.createPipelineLayout({
    bindGroupLayouts: [bindGroupLayout],
  });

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

  const [shadowPipeline, meshPipeline] = await Promise.all([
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
      layout: pipelineLayout,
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
      layout: pipelineLayout,
      multisample: { count: MSAA_SAMPLES },
      primitive: { cullMode: "none", topology: "triangle-list" },
      vertex: {
        buffers: [
          {
            arrayStride: VERTEX_STRIDE,
            attributes: [
              { format: "float32x3", offset: 0, shaderLocation: 0 },
              { format: "float32x3", offset: 12, shaderLocation: 1 },
              { format: "float32x2", offset: 24, shaderLocation: 2 },
              { format: "float32x4", offset: 32, shaderLocation: 3 },
            ],
          },
        ],
        entryPoint: "vsMesh",
        module,
      },
    }),
  ]);

  return {
    bindGroupLayout,
    mapsTexture,
    meshPipeline,
    prtTexture,
    sampler,
    shadowPipeline,
    sheetTexture,
  };
});

/**
 * Attaches a 4x MSAA depth-tested 3D WebGPU paper airplane renderer to any
 * canvas (either the in-card resting surface or the full-viewport flight layer),
 * sharing compiled pipelines, unfolded graph-paper textures, and Cycles UV bakes.
 */
export const attachPaperPlane = async (
  canvas: HTMLCanvasElement,
  signal: AbortSignal
): Promise<PaperPlaneSurface> => {
  const {
    gpu,
    value: {
      bindGroupLayout,
      mapsTexture,
      meshPipeline,
      prtTexture,
      sampler,
      shadowPipeline,
      sheetTexture,
    },
  } = await getSharedResources();
  signal.throwIfAborted();

  const initialVerts = packMeshVertices(BASIC_DART_MESH);
  let vertexCount = BASIC_DART_MESH.vertices.length;
  let foldWeight = 1;
  const vertexBuffer = gpu.device.createBuffer({
    size: initialVerts.byteLength,
    usage: VERTEX_BUFFER_USAGE,
  });
  gpu.device.queue.writeBuffer(
    vertexBuffer,
    0,
    initialVerts.buffer,
    initialVerts.byteOffset,
    initialVerts.byteLength
  );

  const uniformBuffer = gpu.device.createBuffer({
    size: PLANE_FLOATS * 4,
    usage: UNIFORM_USAGE,
  });
  const bindGroup = gpu.device.createBindGroup({
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      {
        binding: 1,
        resource: sheetTexture.createView({ dimension: "2d-array" }),
      },
      { binding: 2, resource: sampler },
      {
        binding: 3,
        resource: mapsTexture.createView({ dimension: "2d-array" }),
      },
      {
        binding: 4,
        resource: prtTexture.createView({ dimension: "2d-array" }),
      },
    ],
    layout: bindGroupLayout,
  });

  const context = configureCanvas(canvas, gpu);
  const data = new Float32Array(PLANE_FLOATS);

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
      data[19] = foldWeight;

      data[20] = rotation[0];
      data[21] = rotation[1];
      data[22] = rotation[2];
      data[23] = 0;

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

      const resolveView = context.getCurrentTexture().createView();
      const sharedEncoder = getFrameEncoder(gpu.device);
      const encoder = sharedEncoder ?? gpu.device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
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

      pass.setPipeline(shadowPipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(4);

      if (frame.bodyOpacity > 0.001) {
        pass.setPipeline(meshPipeline);
        pass.setBindGroup(0, bindGroup);
        pass.setVertexBuffer(0, vertexBuffer);
        pass.draw(vertexCount);
      }

      pass.end();
      if (!sharedEncoder) {
        gpu.device.queue.submit([encoder.finish()]);
      }
    },
    updateFold: (foldProgress) => {
      foldWeight = Math.min(1, Math.max(0, foldProgress));
      const nextMesh = evaluateOrigamiMesh(BASIC_DART_MODEL, foldWeight);
      const nextVerts = packMeshVertices(nextMesh);
      vertexCount = nextMesh.vertices.length;
      gpu.device.queue.writeBuffer(
        vertexBuffer,
        0,
        nextVerts.buffer,
        nextVerts.byteOffset,
        nextVerts.byteLength
      );
    },
  };
};
