import { fireEvent, render, screen } from "@testing-library/react";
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

describe("MossWorld", () => {
  beforeEach(() => {
    pauseLampMock.mockReset();
    captureDeskSnapshotMock.mockClear();
    createMossRendererMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("closes on Escape key and Back button click", () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={0} onRequestClose={onRequestClose} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(onRequestClose.mock.calls[0]?.[0]).toBeInstanceOf(HTMLCanvasElement);

    const onRequestCloseBack = vi.fn();
    render(<MossWorld initialIndex={1} onRequestClose={onRequestCloseBack} />);
    const backButtons = screen.getAllByRole("button", {
      name: "Back to desk",
    });
    const lastBackButton = backButtons.at(-1);
    expect(lastBackButton).not.toBeUndefined();
    fireEvent.click(lastBackButton as HTMLElement);
    expect(onRequestCloseBack).toHaveBeenCalledTimes(1);
  });
});
