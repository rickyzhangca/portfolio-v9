import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getLampConfig,
  getNocturneMix,
  getStudioRig,
  isLampSceneHidden,
  subscribeLamp,
  wakeLamp,
} from "./desk-lamp";
import {
  DEFAULT_GLASS_CAUSTIC,
  type DeskProxy,
  getDeskProxies,
  setDeskShadowPlaneReady,
} from "./desk-proxies";
import shaderSource from "./desk-shadow-shader.wgsl?raw";
import {
  cachePerDevice,
  compileShader,
  configureCanvas,
  createQuadPipeline,
  drawQuad,
  UNIFORM_USAGE,
} from "./gpu";
import { cancelGpuDraw, enqueueGpuDraw } from "./lit-surface";
import { STUDIO_RIG_WGSL } from "./studio-rig-wgsl";

const MAX_CASTERS = 64;
const HEADER_FLOATS = 24;
const CASTER_FLOATS = 16;
const TOTAL_FLOATS = HEADER_FLOATS + MAX_CASTERS * CASTER_FLOATS;
/** 0.5 backing px per CSS px: soft shadows need no full-Retina resolution. */
const PLANE_SCALE = 0.5;
const MAX_PLANE_DIM = 2048;
const FADE_IN_MS = 700;
const ENTRANCE_FADE_MS = 360;
const ENTRANCE_RISE_MS = 820;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(
    gpu,
    await compileShader(gpu.device, `${STUDIO_RIG_WGSL}\n${shaderSource}`)
  )
);

const readEntranceDelay = (
  itemRoot: Element | null,
  cache: WeakMap<Element, number>
) => {
  if (!itemRoot) {
    return 0;
  }
  const cached = cache.get(itemRoot);
  if (cached !== undefined) {
    return cached;
  }
  const raw =
    itemRoot instanceof HTMLElement
      ? itemRoot.style.getPropertyValue("--entrance-delay")
      : "";
  const ms = Number.parseFloat(raw) || 0;
  cache.set(itemRoot, ms);
  return ms;
};

/**
 * Runs the unified z = 0 bare-desk WebGPU shadow plane behind all cards.
 * Subscribes in the "late" phase so it reads the exact frame's finalized
 * `DeskProxy[]` snapshot and batches into the shared GPU submit.
 */
export const runDeskShadowPlane = (
  canvas: HTMLCanvasElement,
  getCameraScale: () => number,
  getCameraOrigin: () => { left: number; top: number } = () => ({
    left: 0,
    top: 0,
  })
) => {
  const abort = new AbortController();
  const owner = {};
  let unsubscribe: (() => void) | null = null;
  let cleanupGpu: (() => void) | null = null;

  const start = async () => {
    const { gpu, value: pipeline } = await getPipeline();
    if (abort.signal.aborted) {
      return;
    }
    const buffer = gpu.device.createBuffer({
      size: TOTAL_FLOATS * 4,
      usage: UNIFORM_USAGE,
    });
    const bindGroup = gpu.device.createBindGroup({
      entries: [{ binding: 0, resource: { buffer } }],
      layout: pipeline.getBindGroupLayout(0),
    });
    const context = configureCanvas(canvas, gpu);
    const data = new Float32Array(TOTAL_FLOATS);
    const delayCache = new WeakMap<Element, number>();
    const mountAt = performance.now();
    let entranceStartedAt: number | null = null;
    let lastSignature = "";

    cleanupGpu = () => {
      setDeskShadowPlaneReady(false);
      context.unconfigure();
      buffer.destroy();
    };

    setDeskShadowPlaneReady(true);

    unsubscribe = subscribeLamp((lamp) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (!(vw > 0 && vh > 0)) {
        return;
      }

      const now = performance.now();
      const hidden = isLampSceneHidden();
      const held = areLampShadowsHeld();
      if (held && entranceStartedAt === null) {
        entranceStartedAt = now;
      } else if (!held) {
        entranceStartedAt = null;
      }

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

      const writeCaster = (
        proxy: DeskProxy,
        fadeAlpha: number,
        riseLift: number
      ) => {
        if (count >= MAX_CASTERS || fadeAlpha <= 0.002) {
          return;
        }
        const base = HEADER_FLOATS + count * CASTER_FLOATS;
        const depthOpacity = proxy.opacity * proxy.depth * fadeAlpha;
        const bottomZ = proxy.bottomZ + riseLift;
        const topZ = proxy.topZ + riseLift;
        const extraLift = proxy.extraLift + riseLift;
        const glass = proxy.glass ? 1 : 0;
        const hasExplicitCaustic =
          proxy.causticR !== undefined &&
          proxy.causticG !== undefined &&
          proxy.causticB !== undefined;
        let causticR = 0;
        let causticG = 0;
        let causticB = 0;
        let causticStrength = 0;
        if (hasExplicitCaustic) {
          causticR = proxy.causticR ?? 0;
          causticG = proxy.causticG ?? 0;
          causticB = proxy.causticB ?? 0;
          causticStrength = causticR + causticG + causticB > 0.001 ? 1 : 0;
        } else if (proxy.glass) {
          [causticR, causticG, causticB] = DEFAULT_GLASS_CAUSTIC;
          causticStrength = 1;
        }
        data[base] = proxy.cx;
        data[base + 1] = proxy.cy;
        data[base + 2] = proxy.halfW;
        data[base + 3] = proxy.halfH;
        data[base + 4] = proxy.cosA;
        data[base + 5] = proxy.sinA;
        data[base + 6] = proxy.radius;
        data[base + 7] = depthOpacity;
        data[base + 8] = bottomZ;
        data[base + 9] = topZ;
        data[base + 10] = extraLift;
        data[base + 11] = glass;
        data[base + 12] = causticR;
        data[base + 13] = causticG;
        data[base + 14] = causticB;
        data[base + 15] = causticStrength;
        count += 1;
        sig += `${Math.round(proxy.cx * 4)},${Math.round(proxy.cy * 4)},${Math.round(proxy.halfW * 4)},${Math.round(proxy.halfH * 4)},${Math.round(proxy.cosA * 100)},${Math.round(bottomZ * 4)},${Math.round(topZ * 4)},${Math.round(depthOpacity * 100)},${glass},${Math.round(causticR * 255)},${Math.round(causticG * 255)},${Math.round(causticB * 255)};`;
      };

      if (!hidden) {
        for (const proxy of proxies) {
          if (!proxy.planeOwned || proxy.opacity <= 0.005) {
            continue;
          }
          let fadeAlpha = 1;
          let riseLift = 0;
          if (entranceStartedAt !== null) {
            const delay = readEntranceDelay(proxy.itemRoot, delayCache);
            const age = Math.max(0, now - entranceStartedAt - delay);
            fadeAlpha = easeOutCubic(Math.min(1, age / ENTRANCE_FADE_MS));
            const land = easeOutCubic(Math.min(1, age / ENTRANCE_RISE_MS));
            riseLift = (1 - land) * 20 * cameraScale;
          }
          writeCaster(proxy, fadeAlpha, riseLift);
        }
      }

      if (sig === lastSignature) {
        return;
      }
      lastSignature = sig;

      data[0] = vw;
      data[1] = vh;
      data[2] = count;
      data[3] = intensity;
      data[4] = lamp.x;
      data[5] = lamp.y;
      data[6] = heightPx;
      data[7] = cameraScale;
      data[8] = nocturneMix;
      data[9] = nocturneGlow;
      data[10] = studioRig.horizon.angleRad;
      data[11] = studioRig.renderPass;
      data[12] = cameraOrigin.left;
      data[13] = cameraOrigin.top;
      data[14] = studioRig.stripTint.x;
      data[15] = studioRig.stripTint.y;
      data[16] = studioRig.horizon.ax;
      data[17] = studioRig.horizon.ay;
      data[18] = studioRig.horizon.z;
      data[19] = studioRig.stripTint.z;
      data[20] = studioRig.horizon.bx;
      data[21] = studioRig.horizon.by;
      data[22] = studioRig.horizon.z;
      data[23] = 0;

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
    }, "late");

    wakeLamp();
  };

  start().catch((error: unknown) => {
    if (!abort.signal.aborted) {
      console.warn("Desk shadow plane unavailable", error);
      setDeskShadowPlaneReady(false);
    }
  });

  return () => {
    abort.abort();
    cancelGpuDraw(owner);
    unsubscribe?.();
    cleanupGpu?.();
  };
};
