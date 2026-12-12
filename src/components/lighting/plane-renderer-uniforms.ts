import {
  evaluateOrigamiMesh,
  getOrigamiModel,
  type OrigamiMesh,
  type PaperPlaneVariant,
  PLANE_CY,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import { packReceiverProxies, RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import { packStudioRig, STUDIO_RIG_FLOATS } from "./lighting-rig";
import type { PlaneRenderFrame } from "./plane-renderer-types";

const PLANE_HEADER_FLOATS = 32;
const PLANE_CASTERS_OFFSET = PLANE_HEADER_FLOATS + STUDIO_RIG_FLOATS;
export const PLANE_FLOATS = PLANE_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;
export const VERTEX_FLOATS = 12;
export const VERTEX_STRIDE = VERTEX_FLOATS * 4;
export const MAX_VERTICES = 512;

export const packMeshVertices = (
  mesh: OrigamiMesh,
  out: Float32Array
): number => {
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

export const createMeshUpdater = (
  device: GPUDevice,
  vertexBuffer: GPUBuffer,
  vertexScratch: Float32Array
) => {
  let lastVariant: PaperPlaneVariant | null = null;
  let lastFold = -1;
  let vertexCount = 0;
  return (variant: PaperPlaneVariant, foldProgress: number) => {
    if (variant !== lastVariant || Math.abs(foldProgress - lastFold) > 1e-4) {
      lastVariant = variant;
      lastFold = foldProgress;
      const mesh = evaluateOrigamiMesh(getOrigamiModel(variant), foldProgress);
      vertexCount = packMeshVertices(mesh, vertexScratch);
      device.queue.writeBuffer(
        vertexBuffer,
        0,
        vertexScratch.buffer,
        vertexScratch.byteOffset,
        vertexCount * VERTEX_STRIDE
      );
    }
    return vertexCount;
  };
};

export const packPlaneFrame = (
  frame: PlaneRenderFrame,
  foldProgress: number,
  vertexCount: number,
  vertexScratch: Float32Array,
  data: Float32Array
) => {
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
};
