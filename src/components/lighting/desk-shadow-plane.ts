import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getLampConfig,
  getLampEntranceStart,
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
/** Matches `canvas-item-rise` (820ms) and `canvas-item-fade` (360ms) in index.css. */
const ENTRANCE_RISE_MS = 820;
const ENTRANCE_RISE_OFFSET_PX = 28;
const ENTRANCE_RISE_SCALE_DELTA = 0.06;
/**
 * DeskShadowPlane fills the entire footprint behind each card; delaying its
 * shadow until the card's opacity fade (~95% opaque at 220ms) keeps solid
 * shadows from bleeding through translucent rising papers, then deepens them
 * smoothly as the card settles onto the desk.
 */
const ENTRANCE_SHADOW_DELAY_MS = 220;
const ENTRANCE_SHADOW_FADE_MS = 380;
const ENTRANCE_REDUCED_DELAY_MS = 140;
const ENTRANCE_REDUCED_FADE_MS = 260;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Exact solver for CSS `cubic-bezier(0.16, 1, 0.3, 1)` used by `canvas-item-rise`. */
const easeOutRise = (t: number) => {
  if (t <= 0) {
    return 0;
  }
  if (t >= 1) {
    return 1;
  }
  let u = t ** 0.4;
  for (let i = 0; i < 4; i += 1) {
    const inv = 1 - u;
    const x = 3 * inv * inv * u * 0.16 + 3 * inv * u * u * 0.3 + u * u * u;
    const dx =
      3 * inv * inv * 0.16 + 6 * inv * u * (0.3 - 0.16) + 3 * u * u * 0.7;
    u = Math.min(1, Math.max(0, u - (x - t) / dx));
  }
  return 1 - (1 - u) ** 3;
};

interface EntranceMeta {
  delayMs: number;
  hasOrigin: boolean;
  originX: number;
  originY: number;
  tiltRad: number;
}

const WHITESPACE_RE = /\s+/u;

const DEFAULT_ENTRANCE_META: EntranceMeta = {
  delayMs: 0,
  hasOrigin: false,
  originX: 0,
  originY: 0,
  tiltRad: 0,
};

const getPipeline = cachePerDevice(async (gpu) =>
  createQuadPipeline(
    gpu,
    await compileShader(gpu.device, `${STUDIO_RIG_WGSL}\n${shaderSource}`)
  )
);

const readEntranceMeta = (
  itemRoot: Element | null,
  cache: WeakMap<Element, EntranceMeta>
): EntranceMeta => {
  if (!itemRoot) {
    return DEFAULT_ENTRANCE_META;
  }
  const cached = cache.get(itemRoot);
  if (cached !== undefined) {
    return cached;
  }
  let meta = DEFAULT_ENTRANCE_META;
  if (itemRoot instanceof HTMLElement) {
    const delayMs =
      Number.parseFloat(itemRoot.style.getPropertyValue("--entrance-delay")) ||
      0;
    const tiltDeg =
      Number.parseFloat(itemRoot.style.getPropertyValue("--entrance-tilt")) ||
      0;
    const parts = itemRoot.style.transformOrigin.trim().split(WHITESPACE_RE);
    const ox = Number.parseFloat(parts[0] ?? "");
    const oy = Number.parseFloat(parts[1] ?? "");
    const hasOrigin = Number.isFinite(ox) && Number.isFinite(oy);
    meta = {
      delayMs,
      hasOrigin,
      originX: hasOrigin ? ox : 0,
      originY: hasOrigin ? oy : 0,
      tiltRad: (tiltDeg * Math.PI) / 180,
    };
  }
  cache.set(itemRoot, meta);
  return meta;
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
  }),
  onSettled?: () => void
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
    const metaCache = new WeakMap<Element, EntranceMeta>();
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const mountAt = performance.now();
    let lastSignature = "";

    cleanupGpu = () => {
      setDeskShadowPlaneReady(false);
      context.unconfigure();
      buffer.destroy();
    };

    setDeskShadowPlaneReady(true);
    onSettled?.();

    unsubscribe = subscribeLamp((lamp) => {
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

      const writeCaster = (
        proxy: DeskProxy,
        fadeAlpha: number,
        riseLift: number,
        riseRemaining: number,
        meta: EntranceMeta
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
        let { cx, cy, halfW, halfH, cosA, sinA, radius } = proxy;
        if (riseRemaining > 1e-4) {
          const s = 1 - ENTRANCE_RISE_SCALE_DELTA * riseRemaining;
          const theta = meta.tiltRad * riseRemaining;
          const c = Math.cos(theta);
          const sn = Math.sin(theta);
          const ox = meta.hasOrigin
            ? cameraOrigin.left + meta.originX * cameraScale
            : cx;
          const oy = meta.hasOrigin
            ? cameraOrigin.top + meta.originY * cameraScale
            : cy;
          const dx = cx - ox;
          const dy = cy - oy;
          cx = ox + (dx * c - dy * sn) * s;
          cy =
            oy +
            (dx * sn + dy * c) * s +
            ENTRANCE_RISE_OFFSET_PX * riseRemaining * cameraScale;
          halfW *= s;
          halfH *= s;
          radius *= s;
          const nextCos = cosA * c - sinA * sn;
          const nextSin = cosA * sn + sinA * c;
          cosA = nextCos;
          sinA = nextSin;
        }
        data[base] = cx;
        data[base + 1] = cy;
        data[base + 2] = halfW;
        data[base + 3] = halfH;
        data[base + 4] = cosA;
        data[base + 5] = sinA;
        data[base + 6] = radius;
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
        sig += `${Math.round(cx * 4)},${Math.round(cy * 4)},${Math.round(halfW * 4)},${Math.round(halfH * 4)},${Math.round(cosA * 100)},${Math.round(bottomZ * 4)},${Math.round(topZ * 4)},${Math.round(depthOpacity * 100)},${glass},${Math.round(causticR * 255)},${Math.round(causticG * 255)},${Math.round(causticB * 255)};`;
      };

      let anyEntranceActive = false;
      if (!hidden) {
        for (const proxy of proxies) {
          if (!proxy.planeOwned || proxy.opacity <= 0.005) {
            continue;
          }
          let fadeAlpha = 1;
          let riseLift = 0;
          let riseRemaining = 0;
          let meta = DEFAULT_ENTRANCE_META;
          if (entranceStartedAt !== null) {
            meta = readEntranceMeta(proxy.itemRoot, metaCache);
            const delay = reducedMotion ? 0 : meta.delayMs;
            const age = Math.max(0, now - entranceStartedAt - delay);
            const shadowDelay = reducedMotion
              ? ENTRANCE_REDUCED_DELAY_MS
              : ENTRANCE_SHADOW_DELAY_MS;
            const shadowFade = reducedMotion
              ? ENTRANCE_REDUCED_FADE_MS
              : ENTRANCE_SHADOW_FADE_MS;
            fadeAlpha = smoothstep((age - shadowDelay) / shadowFade);
            if (!reducedMotion && held && age < ENTRANCE_RISE_MS) {
              riseRemaining = 1 - easeOutRise(age / ENTRANCE_RISE_MS);
              riseLift = riseRemaining * 14 * cameraScale;
            }
            if (fadeAlpha < 1 || riseRemaining > 1e-4) {
              anyEntranceActive = true;
            }
          }
          writeCaster(proxy, fadeAlpha, riseLift, riseRemaining, meta);
        }
      }
      if (anyEntranceActive) {
        wakeLamp();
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
      onSettled?.();
    }
  });

  return () => {
    abort.abort();
    cancelGpuDraw(owner);
    unsubscribe?.();
    cleanupGpu?.();
  };
};
