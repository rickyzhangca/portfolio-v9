import type { Linear2D } from "@/lib/lamp-shadow";
import {
  evaluateReceiverProxy,
  type ReceiverQueryContext,
} from "./desk-proxies-evaluate";
import { readItemZIndex } from "./desk-proxies-order";
import { currentProxies } from "./desk-proxies-state";
import {
  type DeskProxy,
  EMPTY_RECEIVER_SHADOWS,
  type LocalShadowProxy,
  MAX_RECEIVER_PROXIES,
  type ReceiverShadowQuery,
} from "./desk-proxies-types";

export const qHalf = (value: number) => Math.round(value * 2);

export const qHundred = (value: number) => Math.round(value * 100);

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
  const ctx: ReceiverQueryContext = {
    det,
    element,
    entranceAlpha,
    entrancePending: false,
    invScale: 1 / screenScale,
    itemRoot,
    lamp,
    lampHeightPx,
    linear,
    localHeight,
    localWidth,
    maxReachMultiplier,
    rcx: rect.left + rect.width / 2,
    rcy: rect.top + rect.height / 2,
    receiverStackFrame: undefined,
    receiverTopZ,
    receiverZIndex: readItemZIndex(itemRoot),
    rect,
    screenScale,
  };

  const hits: { proxy: LocalShadowProxy; score: number }[] = [];

  for (const proxy of proxies) {
    const hit = evaluateReceiverProxy(ctx, proxy);
    if (hit) {
      hits.push(hit);
    }
  }

  if (hits.length === 0) {
    return ctx.entrancePending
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

  return ctx.entrancePending
    ? { entrancePending: true, key, proxies: selected }
    : { key, proxies: selected };
};
