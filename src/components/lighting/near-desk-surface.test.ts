import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LampListener } from "./desk-lamp-listeners";
import { runNearDeskSurface } from "./near-desk-surface";

const mocks = vi.hoisted(() => ({
  hidden: true,
  listeners: new Set<LampListener>(),
  runLitSurface: vi.fn(),
}));

vi.mock("./desk-lamp", async () => ({
  getFrameTransformCache: (await import("./lamp-shadows")).createTransformCache,
  isLampSceneHidden: () => mocks.hidden,
  subscribeLamp: (listener: LampListener) => {
    mocks.listeners.add(listener);
    return () => mocks.listeners.delete(listener);
  },
}));

vi.mock("./lit-surface", () => ({
  runLitSurface: mocks.runLitSurface,
}));

const tick = () => {
  for (const listener of mocks.listeners) {
    listener({ x: 0, y: 0 }, 0, 0)?.();
  }
};

const mount = (top: number) => {
  const element = document.createElement("div");
  const bounds = vi
    .spyOn(element, "getBoundingClientRect")
    .mockImplementation(() =>
      DOMRect.fromRect({ height: 100, width: 100, y: top })
    );
  const stop = runNearDeskSurface({
    attach: vi.fn(),
    draw: vi.fn(),
    element,
    holdsEntrance: true,
    label: "Test desk surface",
    onReady: vi.fn(),
  });
  return {
    moveTo: (y: number) => {
      bounds.mockReturnValue(DOMRect.fromRect({ height: 100, width: 100, y }));
      tick();
    },
    stop,
  };
};

describe("near-desk lighting", () => {
  beforeEach(() => {
    mocks.hidden = true;
    mocks.runLitSurface.mockReset().mockReturnValue(() => undefined);
  });

  afterEach(() => {
    expect(mocks.listeners.size).toBe(0);
  });

  it("only lets visible surfaces prepare and hold the waiting scene", () => {
    const visible = mount(0);
    const near = mount(innerHeight + 20);
    try {
      tick();
      expect(mocks.runLitSurface).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ holdsEntrance: true })
      );
      mocks.hidden = false;
      tick();
      expect(mocks.runLitSurface).toHaveBeenLastCalledWith(
        expect.objectContaining({ holdsEntrance: false })
      );
      expect(mocks.runLitSurface).toHaveBeenCalledTimes(2);
    } finally {
      visible.stop();
      near.stop();
    }
  });

  it("warms a distant surface once, before a pan brings it on screen", () => {
    mocks.hidden = false;
    const stopSurface = vi.fn();
    mocks.runLitSurface.mockReturnValue(stopSurface);
    const remote = mount(innerHeight + 1000);
    try {
      tick();
      expect(mocks.runLitSurface).not.toHaveBeenCalled();
      remote.moveTo(innerHeight + 300);
      remote.moveTo(0);
      expect(mocks.runLitSurface).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ holdsEntrance: false })
      );
    } finally {
      remote.stop();
    }
    expect(stopSurface).toHaveBeenCalledOnce();
  });
});
