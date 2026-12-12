import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { MossRenderer, MossRenderFrameState } from "./moss-renderer";

export const mockFrameClock = () => {
  let now = 0;
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    id += 1;
    pending.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((key) => {
    pending.delete(key);
  });
  return (ms: number) => {
    now = ms;
    const callbacks = [...pending.values()];
    pending.clear();
    act(() => {
      for (const callback of callbacks) {
        callback(now);
      }
    });
  };
};

export const mockAnimatedRenderer = (
  createMossRendererMock: ReturnType<typeof vi.fn>
) => {
  const draw = vi.fn<(state: MossRenderFrameState) => void>();
  const renderer: MossRenderer = {
    animated: true,
    canvas: document.createElement("canvas"),
    captureFrameBitmap: vi.fn().mockResolvedValue(null),
    destroy: vi.fn(),
    hitTestScreen: vi.fn(() => null),
    render: draw,
    resize: vi.fn(),
    setActiveMedia: vi.fn(),
  };
  createMossRendererMock.mockResolvedValue(renderer);
  return { draw, renderer };
};
