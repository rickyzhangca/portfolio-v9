import type { Linear2D } from "@/lib/lamp-shadow";

/** Up to four elevated neighbor proxies cast onto any single lit surface. */
export const MAX_RECEIVER_PROXIES = 4;
/** Each packed ShadowCaster occupies 3 vec4f (12 floats). */
export const PROXY_FLOATS = 12;
export const RECEIVER_PROXIES_FLOATS = MAX_RECEIVER_PROXIES * PROXY_FLOATS;

/**
 * Optional hex colour attribute on DOM casters (e.g. `data-lamp-caustic="#10b981"`)
 * used by DeskShadowPlane to project transmitted backlit caustics onto the dark
 * obsidian desk in Nocturne mode.
 */
export const LAMP_CAUSTIC_ATTRIBUTE = "data-lamp-caustic";

/** Default emerald caustic tint for frosted-glass casters (`#10b981`). */
export const DEFAULT_GLASS_CAUSTIC = [16 / 255, 185 / 255, 129 / 255] as const;

const HEX_SHORT_PATTERN = /^#([0-9a-f]{3})$/iu;
const HEX_FULL_PATTERN = /^#([0-9a-f]{6})$/iu;

/**
 * Parses a hex colour (`#rgb` or `#rrggbb`) or normalized RGB tuple (`0..1`)
 * into a clamped `[r, g, b]` tuple in `0..1`, or `null` when absent/invalid.
 */
export const parseCausticColor = (
  value: string | readonly [number, number, number] | null | undefined
): readonly [number, number, number] | null => {
  if (!value) {
    return null;
  }
  if (typeof value !== "string") {
    const [r, g, b] = value;
    if (!(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b))) {
      return null;
    }
    return [
      Math.min(Math.max(r, 0), 1),
      Math.min(Math.max(g, 0), 1),
      Math.min(Math.max(b, 0), 1),
    ];
  }
  const trimmed = value.trim();
  const full = HEX_FULL_PATTERN.exec(trimmed);
  if (full?.[1]) {
    const [, hex] = full;
    return [
      Number.parseInt(hex.slice(0, 2), 16) / 255,
      Number.parseInt(hex.slice(2, 4), 16) / 255,
      Number.parseInt(hex.slice(4, 6), 16) / 255,
    ];
  }
  const short = HEX_SHORT_PATTERN.exec(trimmed);
  if (short?.[1]) {
    const [, shortHex] = short;
    const [r = "0", g = "0", b = "0"] = shortHex;
    return [
      Number.parseInt(r + r, 16) / 255,
      Number.parseInt(g + g, 16) / 255,
      Number.parseInt(b + b, 16) / 255,
    ];
  }
  return null;
};

export type DeskCasterKind = "box" | "circle" | "folder";

const SHAPE_CODE: Record<DeskCasterKind, number> = {
  box: 0,
  circle: 0,
  folder: 1,
};

/** Registered by self-lit 3D WebGPU cards (MacBook, DeLorean, ID-1, etc.). */
export interface DeskCasterState {
  /** Height of the caster's bottom face above z = 0, in local px. */
  bottomZ: number;
  /** Optional backlit caustic tint (`#rrggbb` or normalized `[r, g, b]`) for Nocturne desk caustics. */
  caustic?: readonly [number, number, number] | string;
  /** Shadow opacity multiplier (1 default). */
  depth?: number;
  /** True for frosted-glass casters that transmit tinted light and rim caustics. */
  glass?: boolean;
  /** Optional symmetric inset inside the element bounds, in local px. */
  insetX?: number;
  insetY?: number;
  /** True when DeskShadowPlane should draw this caster's z = 0 shadow. */
  planeOwned: boolean;
  /** Corner radius in local px (use half width for circles). */
  radius: number;
  /** Resting topZ in local px (used for contact shadow spread). */
  restZ?: number;
  shape: DeskCasterKind;
  /** Height of the caster's top surface above z = 0, in local px. */
  topZ: number;
}

/** One visible caster on the desk for the current lamp frame, in screen px. */
export interface DeskProxy {
  bottomZ: number;
  /** Normalized blue channel (0..1) of optional Nocturne backlit caustic tint. */
  causticB?: number;
  /** Normalized green channel (0..1) of optional Nocturne backlit caustic tint. */
  causticG?: number;
  /** Normalized red channel (0..1) of optional Nocturne backlit caustic tint. */
  causticR?: number;
  cosA: number;
  cx: number;
  cy: number;
  depth: number;
  element: HTMLElement;
  /** Extra lift above resting height, in screen px (fades contact shadow). */
  extraLift: number;
  /** True for frosted-glass casters (default false). */
  glass?: boolean;
  halfH: number;
  halfW: number;
  itemRoot: Element | null;
  opacity: number;
  /** A desk-plane copy of another proxy's shadow; receivers skip it. */
  planeOnly?: boolean;
  planeOwned: boolean;
  radius: number;
  shape: DeskCasterKind;
  sinA: number;
  topZ: number;
  /** Canvas item stacking z-index, used to enforce visual paint order. */
  zIndex: number;
}

/** A neighbor caster transformed into a receiver's untransformed local px. */
export interface LocalShadowProxy {
  bottomZ: number;
  cosA: number;
  cx: number;
  cy: number;
  depthOpacity: number;
  halfH: number;
  halfW: number;
  radius: number;
  shapeCode: number;
  sinA: number;
  topZ: number;
}

export interface ReceiverShadowQuery {
  /** True while at least one overlapping caster is still fading in from entrance. */
  entrancePending?: boolean;
  key: string;
  proxies: LocalShadowProxy[];
}

export const EMPTY_RECEIVER_SHADOWS: ReceiverShadowQuery = {
  key: "",
  proxies: [],
};

const registeredCasters = new Map<HTMLElement, () => DeskCasterState | null>();
const liveHeights = new WeakMap<HTMLElement, number>();
let currentProxies: DeskProxy[] = [];
let planeReady = false;

/** Records a caster's smoothed live topZ (in local px) for receiver queries. */
export const setLiveCasterHeight = (
  element: HTMLElement,
  topZLocal: number
) => {
  liveHeights.set(element, topZLocal);
};

export const getLiveCasterHeight = (
  element: HTMLElement | null | undefined,
  fallback: number
) => (element ? (liveHeights.get(element) ?? fallback) : fallback);

/** Reads the inline stacking z-index of a canvas item wrapper. */
export const readItemZIndex = (itemRoot: Element | null) => {
  if (!itemRoot) {
    return 0;
  }
  if (itemRoot instanceof HTMLElement && itemRoot.style.zIndex !== "") {
    return Number(itemRoot.style.zIndex) || 0;
  }
  const child = itemRoot.firstElementChild;
  if (child instanceof HTMLElement && child.style.zIndex !== "") {
    return Number(child.style.zIndex) || 0;
  }
  return 0;
};

/**
 * True when `caster` is painted visually above `receiver` on the desk:
 * higher canvas item zIndex, or equal zIndex and later in DOM order.
 */
const isPaintedAbove = (
  casterItemRoot: Element | null,
  casterZIndex: number,
  receiverItemRoot: Element | null,
  receiverZIndex: number
) => {
  if (casterZIndex !== receiverZIndex) {
    return casterZIndex > receiverZIndex;
  }
  if (
    casterItemRoot &&
    receiverItemRoot &&
    casterItemRoot !== receiverItemRoot
  ) {
    return Boolean(
      // biome-ignore lint/suspicious/noBitwiseOperators: DOM compareDocumentPosition bitmask
      receiverItemRoot.compareDocumentPosition(casterItemRoot) &
        Node.DOCUMENT_POSITION_FOLLOWING
    );
  }
  return false;
};

/** Registers a self-lit 3D card so it casts onto z = 0 and lower cards. */
export const registerDeskCaster = (
  element: HTMLElement,
  read: () => DeskCasterState | null
) => {
  registeredCasters.set(element, read);
  return () => {
    if (registeredCasters.get(element) === read) {
      registeredCasters.delete(element);
    }
  };
};

export const getRegisteredDeskCasters = () => registeredCasters;

export const setDeskShadowPlaneReady = (ready: boolean) => {
  planeReady = ready;
};

export const isDeskShadowPlaneReady = () => planeReady;

export interface DeskProxiesCamera {
  left: number;
  scale: number;
  top: number;
}

let measuredProxies: DeskProxy[] = [];
let measuredCamera: DeskProxiesCamera = { left: 0, scale: 1, top: 0 };
let followedCamera = measuredCamera;

/** Publishes the frame's proxies, measured under `camera` (screen px). */
export const setDeskProxies = (
  proxies: DeskProxy[],
  camera: DeskProxiesCamera = measuredCamera
) => {
  measuredProxies = proxies;
  measuredCamera = camera;
  followedCamera = camera;
  currentProxies = proxies;
};

/**
 * While the entrance holds the proxies, the user may already pan or zoom.
 * Proxies are in screen px, and the shadow plane and receivers draw in
 * screen space, so carry the held proxies with the camera instead of
 * leaving their shadows where the cards were.
 */
export const followDeskProxiesCamera = (camera: DeskProxiesCamera) => {
  if (
    camera.left === followedCamera.left &&
    camera.top === followedCamera.top &&
    camera.scale === followedCamera.scale
  ) {
    return;
  }
  followedCamera = camera;
  if (!(measuredCamera.scale > 0 && camera.scale > 0)) {
    return;
  }
  const zoom = camera.scale / measuredCamera.scale;
  currentProxies = measuredProxies.map((proxy) => ({
    ...proxy,
    bottomZ: proxy.bottomZ * zoom,
    cx: camera.left + (proxy.cx - measuredCamera.left) * zoom,
    cy: camera.top + (proxy.cy - measuredCamera.top) * zoom,
    extraLift: proxy.extraLift * zoom,
    halfH: proxy.halfH * zoom,
    halfW: proxy.halfW * zoom,
    radius: proxy.radius * zoom,
    topZ: proxy.topZ * zoom,
  }));
};

export const getDeskProxies = (): readonly DeskProxy[] => currentProxies;

const qHalf = (value: number) => Math.round(value * 2);
const qHundred = (value: number) => Math.round(value * 100);

const readStackFrame = (element: Element | null) => {
  const frame = element?.closest<HTMLElement>("[data-repulsion-card-id]");
  if (!frame) {
    return null;
  }
  return { frame, zIndex: Number(frame.style.zIndex) || 0 };
};

/**
 * Finds up to `MAX_RECEIVER_PROXIES` elevated desk casters whose projected
 * shadow at `receiverTopZ` overlaps the receiver, transformed into the
 * receiver's untransformed local CSS px.
 */
export const queryReceiverProxies = (
  element: HTMLElement,
  receiverTopZLocal: number,
  localWidth: number,
  localHeight: number,
  linear: Linear2D,
  rect: DOMRect,
  screenScale: number,
  lamp: { x: number; y: number },
  lampHeightPx: number,
  proxies: readonly DeskProxy[] = currentProxies,
  maxReachMultiplier = 1.6,
  entranceAlpha?: (itemRoot: Element | null) => number
): ReceiverShadowQuery => {
  if (proxies.length === 0 || screenScale <= 1e-4) {
    return EMPTY_RECEIVER_SHADOWS;
  }
  const det = linear.a * linear.d - linear.b * linear.c;
  if (Math.abs(det) < 1e-4) {
    return EMPTY_RECEIVER_SHADOWS;
  }
  const receiverTopZ = receiverTopZLocal * screenScale;
  const itemRoot = element.closest(".canvas-entrance-item");
  const receiverZIndex = readItemZIndex(itemRoot);
  let receiverStackFrame: ReturnType<typeof readStackFrame> | undefined;
  const rcx = rect.left + rect.width / 2;
  const rcy = rect.top + rect.height / 2;
  const invScale = 1 / screenScale;

  const hits: { proxy: LocalShadowProxy; score: number }[] = [];
  let entrancePending = false;

  for (const proxy of proxies) {
    if (
      proxy.opacity <= 0.005 ||
      proxy.planeOnly ||
      proxy.element === element
    ) {
      continue;
    }
    if (proxy.element.contains(element) || element.contains(proxy.element)) {
      continue;
    }
    const isIntraStack = itemRoot !== null && proxy.itemRoot === itemRoot;
    if (isIntraStack) {
      if (receiverStackFrame === undefined) {
        receiverStackFrame = readStackFrame(element);
      }
      const proxyStackFrame = readStackFrame(proxy.element);
      if (
        !(
          receiverStackFrame &&
          proxyStackFrame &&
          proxyStackFrame.frame !== receiverStackFrame.frame &&
          proxyStackFrame.zIndex > receiverStackFrame.zIndex
        )
      ) {
        continue;
      }
    } else if (
      // Lower-z cards painted underneath a higher-z card must never cast shadows
      // upward through it. Only cards painted above this receiver cast onto it.
      !isPaintedAbove(proxy.itemRoot, proxy.zIndex, itemRoot, receiverZIndex)
    ) {
      continue;
    }
    // A card painted above a taller resting object (e.g. About dropped on top
    // of MacBook) physically rests on its surface rather than sinking into it.
    // A folder cover resting over its own tucked cards sits tightly on top of
    // them, so its bottom clings close for crisp edge occlusion while its top
    // keeps the cover's full directional shadow reach.
    const minBottomZ = receiverTopZ + 1.5 * screenScale;
    const minTopZ = receiverTopZ + 3.5 * screenScale;
    const effectiveBottomZ =
      isIntraStack && proxy.shape === "folder"
        ? minBottomZ
        : Math.max(proxy.bottomZ, minBottomZ);
    const effectiveTopZ = Math.max(proxy.topZ, minTopZ);
    const dz = effectiveTopZ - receiverTopZ;

    const awayX = proxy.cx - lamp.x;
    const awayY = proxy.cy - lamp.y;
    const dist = Math.hypot(awayX, awayY);
    const reach = Math.min(
      dist * (dz / Math.max(lampHeightPx - effectiveTopZ, 1)),
      dz * maxReachMultiplier
    );
    const dirX = dist > 0.001 ? awayX / dist : 0;
    const dirY = dist > 0.001 ? awayY / dist : 0;
    const blur = 1.5 + dz * 0.45 + reach * 0.15;
    const margin = blur * 2.6 + 8;

    const extX =
      Math.abs(proxy.cosA) * proxy.halfW + Math.abs(proxy.sinA) * proxy.halfH;
    const extY =
      Math.abs(proxy.sinA) * proxy.halfW + Math.abs(proxy.cosA) * proxy.halfH;

    const endX = proxy.cx + dirX * reach;
    const endY = proxy.cy + dirY * reach;
    const minX = Math.min(proxy.cx, endX) - extX - margin;
    const maxX = Math.max(proxy.cx, endX) + extX + margin;
    const minY = Math.min(proxy.cy, endY) - extY - margin;
    const maxY = Math.max(proxy.cy, endY) + extY + margin;

    if (
      maxX < rect.left ||
      minX > rect.right ||
      maxY < rect.top ||
      minY > rect.bottom
    ) {
      continue;
    }

    const alphaScale =
      !isIntraStack && entranceAlpha ? entranceAlpha(proxy.itemRoot) : 1;
    if (alphaScale < 1) {
      entrancePending = true;
    }
    if (alphaScale <= 0.005) {
      continue;
    }

    const dx = proxy.cx - rcx;
    const dy = proxy.cy - rcy;
    const lx = localWidth / 2 + (linear.d * dx - linear.c * dy) / det;
    const ly = localHeight / 2 + (-linear.b * dx + linear.a * dy) / det;

    const ux = (linear.d * proxy.cosA - linear.c * proxy.sinA) / det;
    const uy = (-linear.b * proxy.cosA + linear.a * proxy.sinA) / det;
    const uLen = Math.hypot(ux, uy) || 1;

    const overlapW = Math.min(maxX, rect.right) - Math.max(minX, rect.left);
    const overlapH = Math.min(maxY, rect.bottom) - Math.max(minY, rect.top);
    const effectiveOpacity = proxy.opacity * alphaScale;
    const score = overlapW * overlapH * effectiveOpacity * proxy.depth;

    hits.push({
      proxy: {
        bottomZ: effectiveBottomZ * invScale,
        cosA: ux / uLen,
        cx: lx,
        cy: ly,
        depthOpacity: effectiveOpacity * proxy.depth,
        halfH: proxy.halfH * invScale,
        halfW: proxy.halfW * invScale,
        radius: proxy.radius * invScale,
        shapeCode: SHAPE_CODE[proxy.shape],
        sinA: uy / uLen,
        topZ: effectiveTopZ * invScale,
      },
      score,
    });
  }

  if (hits.length === 0) {
    return entrancePending
      ? { entrancePending: true, key: "", proxies: [] }
      : EMPTY_RECEIVER_SHADOWS;
  }

  hits.sort((a, b) => b.score - a.score);
  const selected = hits
    .slice(0, MAX_RECEIVER_PROXIES)
    .map((entry) => entry.proxy);

  let key = "";
  for (const p of selected) {
    key += `${qHalf(p.cx)},${qHalf(p.cy)},${qHalf(p.halfW)},${qHalf(p.halfH)},${qHundred(p.cosA)},${qHundred(p.sinA)},${qHalf(p.bottomZ)},${qHalf(p.topZ)},${qHundred(p.depthOpacity)};`;
  }

  return entrancePending
    ? { entrancePending: true, key, proxies: selected }
    : { key, proxies: selected };
};

/**
 * Packs up to `MAX_RECEIVER_PROXIES` local proxies into a Float32Array uniform
 * buffer starting at `floatOffset` (each entry = 12 floats = 3 vec4f).
 * Unused slots are zero-filled so the shader exits early on `axes.w <= 0`.
 */
export const packReceiverProxies = (
  proxies: readonly LocalShadowProxy[],
  target: Float32Array,
  floatOffset: number,
  extraOffsetX = 0,
  extraOffsetY = 0
) => {
  for (let i = 0; i < MAX_RECEIVER_PROXIES; i += 1) {
    const base = floatOffset + i * PROXY_FLOATS;
    const p = proxies[i];
    if (!p) {
      target.fill(0, base, base + PROXY_FLOATS);
      continue;
    }
    target[base] = p.cx + extraOffsetX;
    target[base + 1] = p.cy + extraOffsetY;
    target[base + 2] = p.halfW;
    target[base + 3] = p.halfH;
    target[base + 4] = p.cosA;
    target[base + 5] = p.sinA;
    target[base + 6] = p.radius;
    target[base + 7] = p.depthOpacity;
    target[base + 8] = p.bottomZ;
    target[base + 9] = p.topZ;
    target[base + 10] = p.shapeCode;
    target[base + 11] = 0;
  }
};
