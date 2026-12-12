import type { DeskCasterState, DeskProxy } from "./desk-proxies-types";

export const registeredCasters = new Map<
  HTMLElement,
  () => DeskCasterState | null
>();

export const liveHeights = new WeakMap<HTMLElement, number>();

export let currentProxies: DeskProxy[] = [];

export let planeReady = false;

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

export let measuredProxies: DeskProxy[] = [];

export let measuredCamera: DeskProxiesCamera = { left: 0, scale: 1, top: 0 };

export let followedCamera = measuredCamera;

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
