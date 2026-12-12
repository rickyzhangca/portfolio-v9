import type { Gpu } from "./gpu";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getLampConfig,
  getLampEntranceStart,
  getNocturneMix,
  getStudioRig,
  isLampSceneHidden,
  wakeLamp,
} from "./desk-lamp";
import { getDeskProxies } from "./desk-proxies";
import {
  writeShadowCaster,
  writeShadowHeader,
} from "./desk-shadow-plane-casters";
import {
  CASTER_FLOATS,
  easeOutCubic,
  type EntranceMeta,
  FADE_IN_MS,
  HEADER_FLOATS,
  MAX_PLANE_DIM,
  PLANE_SCALE,
  readEntranceState,
} from "./desk-shadow-plane-entrance";
import { drawQuad } from "./gpu";
import { enqueueGpuDraw } from "./lit-surface";

export interface ShadowPlaneUpdateInput {
  abort: AbortController;
  bindGroup: GPUBindGroup;
  buffer: GPUBuffer;
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  data: Float32Array;
  getCameraOrigin: () => { left: number; top: number };
  getCameraScale: () => number;
  gpu: Gpu;
  metaCache: WeakMap<Element, EntranceMeta>;
  mountAt: number;
  owner: object;
  pipeline: GPURenderPipeline;
  reducedMotion: boolean;
}

export const createShadowPlaneUpdate = ({
  abort,
  bindGroup,
  buffer,
  canvas,
  context,
  data,
  getCameraOrigin,
  getCameraScale,
  gpu,
  metaCache,
  mountAt,
  owner,
  pipeline,
  reducedMotion,
}: ShadowPlaneUpdateInput) => {
  let lastSignature = "";

  return (lamp: { x: number; y: number }) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!(vw > 0 && vh > 0)) {
      return;
    }

    const now = performance.now();
    const hidden = isLampSceneHidden();
    const held = areLampShadowsHeld();
    const entranceStartedAt = getLampEntranceStart();

    const intensity = hidden
      ? 0
      : easeOutCubic(Math.min(1, (now - mountAt) / FADE_IN_MS));
    if (!hidden && now - mountAt < FADE_IN_MS) {
      wakeLamp();
    }
    if (held) {
      wakeLamp();
    }

    const proxies = getDeskProxies();
    const lampConfig = getLampConfig();
    const heightPx = getEffectiveLampHeight();
    const nocturneMix = getNocturneMix();
    const studioRig = getStudioRig();
    const nocturneGlow =
      lampConfig.nocturneGlow ?? DEFAULT_LAMP_CONFIG.nocturneGlow;
    const nocturneAngleDeg =
      lampConfig.nocturneAngleDeg ?? DEFAULT_LAMP_CONFIG.nocturneAngleDeg;
    const cameraScale = getCameraScale();
    const cameraOrigin = getCameraOrigin();
    const pixelWidth = Math.max(
      1,
      Math.min(MAX_PLANE_DIM, Math.round(vw * PLANE_SCALE))
    );
    const pixelHeight = Math.max(
      1,
      Math.min(MAX_PLANE_DIM, Math.round(vh * PLANE_SCALE))
    );

    let count = 0;
    const originSig =
      nocturneMix > 0.001
        ? `${Math.round(cameraOrigin.left * 2)},${Math.round(cameraOrigin.top * 2)}|${Math.round(studioRig.horizon.z * 2)}`
        : "";
    let sig = `${pixelWidth}x${pixelHeight}|${Math.round(lamp.x * 2)},${Math.round(lamp.y * 2)},${Math.round(heightPx * 2)}|${Math.round(intensity * 100)}|${Math.round(nocturneMix * 1000)},${Math.round(nocturneGlow * 100)},${Math.round(nocturneAngleDeg * 10)}|${originSig}|${studioRig.renderPass}|${studioRig.stripTint.x.toFixed(3)},${studioRig.stripTint.y.toFixed(3)},${studioRig.stripTint.z.toFixed(3)}|`;

    let anyEntranceActive = false;
    if (!hidden) {
      for (const proxy of proxies) {
        if (!proxy.planeOwned || proxy.opacity <= 0.005) {
          continue;
        }
        const { active, fadeAlpha, meta, riseLift, riseRemaining } =
          readEntranceState({
            cameraScale,
            entranceStartedAt,
            held,
            metaCache,
            now,
            proxy,
            reducedMotion,
          });
        if (active) {
          anyEntranceActive = true;
        }
        const casterSig = writeShadowCaster(
          data,
          count,
          cameraOrigin,
          cameraScale,
          proxy,
          fadeAlpha,
          riseLift,
          riseRemaining,
          meta
        );
        if (casterSig !== null) {
          count += 1;
          sig += casterSig;
        }
      }
    }
    if (anyEntranceActive) {
      wakeLamp();
    }

    if (sig === lastSignature) {
      return;
    }
    lastSignature = sig;

    writeShadowHeader(data, {
      cameraOrigin,
      cameraScale,
      count,
      heightPx,
      intensity,
      lamp,
      nocturneGlow,
      nocturneMix,
      studioRig,
      vh,
      vw,
    });

    const submitCount = count;
    return () => {
      if (abort.signal.aborted) {
        return;
      }
      enqueueGpuDraw(owner, () => {
        if (abort.signal.aborted) {
          return;
        }
        gpu.device.queue.writeBuffer(
          buffer,
          0,
          data.buffer,
          0,
          (HEADER_FLOATS + submitCount * CASTER_FLOATS) * 4
        );
        drawQuad(gpu, canvas, context, pipeline, bindGroup, {
          height: pixelHeight,
          width: pixelWidth,
        });
      });
    };
  };
};
