import type { Origin } from "./language-morph-types";

let pendingOrigin: Origin | null = null;

/** Where the next switch was asked from; the ripple spreads from there. */
export function setLanguageMorphOrigin(origin: Origin) {
  pendingOrigin = origin;
}

export function takeOrigin(): Origin {
  const origin = pendingOrigin ?? {
    slow: false,
    x: window.innerWidth,
    y: window.innerHeight,
  };
  pendingOrigin = null;
  return origin;
}
