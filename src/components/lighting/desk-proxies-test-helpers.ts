import type { DeskProxy } from "./desk-proxies";

export const makeRect = (
  left: number,
  top: number,
  width: number,
  height: number
): DOMRect =>
  ({
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
  }) as DOMRect;

export const makeProxy = (overrides: Partial<DeskProxy> = {}): DeskProxy => ({
  bottomZ: 28,
  cosA: 1,
  cx: 150,
  cy: 150,
  depth: 1,
  element: document.createElement("div"),
  extraLift: 16,
  halfH: 60,
  halfW: 80,
  itemRoot: document.createElement("div"),
  opacity: 1,
  planeOwned: true,
  radius: 12,
  shape: "box",
  sinA: 0,
  topZ: 30,
  zIndex: 10,
  ...overrides,
});
