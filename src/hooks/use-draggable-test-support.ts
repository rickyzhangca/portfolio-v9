import { vi } from "vitest";
import {
  createMockMouseEvent as createRawMouseEvent,
  createMockTouchEvent as createRawTouchEvent,
} from "@/test-utils/test-helpers";

export const rafCallbacks = new Map<number, FrameRequestCallback>();

export const flushRaf = () => {
  const callbacks = Array.from(rafCallbacks.values());
  rafCallbacks.clear();
  for (const callback of callbacks) {
    callback(0);
  }
};

export const createMockMouseEvent = (
  x: number,
  y: number,
  clientX: number,
  clientY: number
) =>
  ({
    ...createRawMouseEvent(x, y, clientX, clientY),
    button: 0,
  }) as React.MouseEvent;

export const createMockTouchEvent = (
  touches: Array<{ clientX: number; clientY: number }>
) => {
  const identifiedTouches = touches.map((touch, identifier) => ({
    ...touch,
    identifier,
  }));
  return {
    ...createRawTouchEvent(identifiedTouches),
    changedTouches: identifiedTouches,
  } as unknown as React.TouchEvent;
};

export const createTouch = (
  identifier: number,
  clientX: number,
  clientY: number
) => ({ identifier, clientX, clientY }) as Touch;

export const createTouchStartEvent = (
  touches: Touch[],
  changedTouches = touches
) =>
  ({
    touches,
    changedTouches,
    target: { closest: () => null },
    stopPropagation: vi.fn(),
  }) as unknown as React.TouchEvent;

export const dispatchTouchEvent = (
  type: string,
  touches: Touch[],
  changedTouches: Touch[]
) => {
  const event = new Event(type);
  Object.defineProperties(event, {
    changedTouches: { value: changedTouches },
    touches: { value: touches },
  });
  window.dispatchEvent(event);
};

let nextRafId = 1;

export const installRafMocks = () => {
  vi.clearAllMocks();

  nextRafId = 1;
  rafCallbacks.clear();

  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const id = nextRafId;
    nextRafId += 1;
    rafCallbacks.set(id, callback);
    return id;
  });

  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    rafCallbacks.delete(id);
  });
};
