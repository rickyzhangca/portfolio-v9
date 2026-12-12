import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pauseLampMock = vi.hoisted(() => vi.fn());
const syncPausedLampNowMock = vi.hoisted(() => vi.fn());
const createMossRendererMock = vi.hoisted(() => vi.fn());
const captureDeskSnapshotMock = vi.hoisted(() =>
  vi.fn(() => document.createElement("canvas"))
);

vi.mock("@/components/lighting/desk-lamp", () => ({
  pauseLamp: pauseLampMock,
  syncPausedLampNow: syncPausedLampNowMock,
}));

vi.mock("./moss-renderer", () => ({
  createMossRenderer: createMossRendererMock,
}));

vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: captureDeskSnapshotMock,
}));

import { MossWorld } from "./moss-world";
import {
  mockAnimatedRenderer,
  mockFrameClock,
} from "./moss-world-test-support";

describe("MossWorld", () => {
  beforeEach(() => {
    pauseLampMock.mockReset();
    captureDeskSnapshotMock.mockClear();
    createMossRendererMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses one loop, pacing ambient ASCII but rendering camera input on the next refresh", async () => {
    const frame = mockFrameClock();
    const advance = (tick: number) => frame((tick * 1000) / 120);
    const { draw, renderer } = mockAnimatedRenderer(createMossRendererMock);
    const { unmount } = render(
      <MossWorld initialIndex={0} onRequestClose={vi.fn()} />
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());

    for (let tick = 0; tick < 120; tick += 1) {
      advance(tick);
    }
    expect(draw).toHaveBeenCalledTimes(30);
    advance(120);
    draw.mockClear();
    fireEvent.keyDown(window, { key: "+" });
    for (let tick = 121; tick <= 128; tick += 1) {
      advance(tick);
    }
    expect(draw).toHaveBeenCalledTimes(8);
    expect(draw.mock.calls[0]?.[0].camera.zoom).toBeGreaterThan(1);
    unmount();
    advance(129);
    expect(draw).toHaveBeenCalledTimes(8);
  });

  it("moves through clear air, then retraces the current altitude if takeoff is interrupted inside cloud", async () => {
    const frame = mockFrameClock();
    const { draw, renderer } = mockAnimatedRenderer(createMossRendererMock);
    const desk = document.createElement("div");
    const wrapper = desk.appendChild(document.createElement("div"));
    wrapper.className = "react-transform-wrapper";
    const onAscentComplete = vi.fn();
    const onRequestClose = vi.fn();
    render(
      <MossWorld
        canvasWindow={{ current: desk }}
        deskHidden={false}
        initialIndex={0}
        onAscentComplete={onAscentComplete}
        onRequestClose={onRequestClose}
      />
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
    const cloud = () => draw.mock.lastCall?.[0].transition?.skyProgress;
    frame(0);
    const ground = wrapper.style.transform;
    frame(450);
    expect(cloud()).toBe(0);
    expect(wrapper.style.transform).not.toBe(ground);
    frame(1150);
    const inCloud = cloud();
    const midFlight = wrapper.style.transform;
    expect(inCloud).toBeGreaterThan(0);
    expect(inCloud).toBeLessThan(1);
    fireEvent.keyDown(window, { key: "Escape" });
    frame(1150);
    expect(cloud()).toBe(inCloud);
    expect(wrapper.style.transform).toBe(midFlight);
    expect(wrapper.style.opacity).toBe("1");
    frame(2000);
    expect(cloud()).toBe(0);
    expect(wrapper.style.transform).not.toBe(ground);
    expect(onRequestClose).not.toHaveBeenCalled();
    // Only the rest of the descent remains (a full one would end at 3550).
    frame(2600);
    expect(onRequestClose).toHaveBeenCalledOnce();
    expect(onAscentComplete).not.toHaveBeenCalled();
    expect(desk.hasAttribute("data-moss-flight")).toBe(false);
  });
});
