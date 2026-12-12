import { afterEach, beforeEach, expect, vi } from "vitest";

export let lamp: typeof import("./desk-lamp");
export let frames: Map<number, FrameRequestCallback>;
let clock = 0;
export const cleanups: (() => void)[] = [];

export const advanceClock = (milliseconds: number) => {
  clock += milliseconds;
};

export const step = () => {
  clock += 1000 / 60;
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) {
    callback(clock);
  }
};

export const settle = () => {
  for (let count = 0; frames.size && count < 300; count += 1) {
    step();
  }
  expect(frames.size).toBe(0);
};

export const setupLampTests = () => {
  beforeEach(async () => {
    vi.resetModules();
    frames = new Map();
    clock = 0;
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      id += 1;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (frame: number) =>
      frames.delete(frame)
    );
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    lamp = await import("./desk-lamp");
  });
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
};
