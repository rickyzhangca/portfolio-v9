import { vi } from "vitest";
import type { LampPosition } from "./desk-lamp";
import { lamp } from "./lit-surface-test-lamp";

type LitSurfaceModule = typeof import("./lit-surface");

/** The surface module under test and the clock the frames set, per test. */
export const ctx = {
  clock: 0,
  litSurface: undefined as unknown as LitSurfaceModule,
};

/** A 100 px square whose top-left corner sits at (left, top) on screen. */
export const createElement = (left = 0, top = 0) => {
  const element = document.createElement("div");
  Object.defineProperty(element, "offsetWidth", {
    configurable: true,
    value: 100,
  });
  Object.defineProperty(element, "offsetHeight", {
    configurable: true,
    value: 100,
  });
  element.getBoundingClientRect = () =>
    DOMRect.fromRect({ height: 100, width: 100, x: left, y: top });
  document.body.append(element);
  return element;
};

export const startSurface = ({
  canvases,
  element,
  left = 0,
  maxPixelScale,
  motionScale,
  prominence,
  receiverHeight,
  step,
  top = 0,
  warmOffscreen,
}: {
  canvases?: number;
  element?: HTMLElement;
  left?: number;
  maxPixelScale?: number;
  motionScale?: number;
  prominence?: () => number;
  receiverHeight?: number;
  step?: () => readonly number[];
  top?: number;
  warmOffscreen?: boolean;
} = {}) => {
  const draw = vi.fn();
  const onReady = vi.fn();
  const stop = ctx.litSurface.runLitSurface({
    attach: () => Promise.resolve({ destroy: vi.fn() }),
    canvases,
    draw,
    element: element ?? createElement(left, top),
    label: "Test surface",
    maxPixelScale,
    motionScale,
    onReady,
    prominence,
    receiverHeight,
    step,
    warmOffscreen,
  });
  return { draw, onReady, stop };
};

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

export const frame = async (
  position: LampPosition,
  time: number,
  pointer: LampPosition = position
) => {
  ctx.clock = time;
  lamp.pointer = pointer;
  for (const listener of lamp.listeners) {
    listener(position, time, 1 / 60);
  }
  await settle();
};

// Frames this far apart are pauses, which leave the draw budget alone.
export const PAUSE_MS = 1000;

export const createMockGpu = () => {
  const pass = {
    draw: vi.fn(),
    end: vi.fn(),
    setBindGroup: vi.fn(),
    setPipeline: vi.fn(),
  };
  const encoder = {
    beginRenderPass: vi.fn(() => pass),
    finish: vi.fn(() => ({}) as GPUCommandBuffer),
  };
  const device = {
    createCommandEncoder: vi.fn(() => encoder),
    queue: { submit: vi.fn() },
  } as unknown as GPUDevice;
  const context = {
    getCurrentTexture: vi.fn(() => ({ createView: vi.fn(() => ({})) })),
  } as unknown as GPUCanvasContext;
  return {
    context,
    device,
    encoder,
    gpu: { device, format: "bgra8unorm" as GPUTextureFormat },
    pass,
  };
};
