import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { CanvasSessionContext } from "@/context/canvas-session";
import { renderWithDesktopCanvas } from "@/test-utils/render-desktop-canvas";
import { createMockFunStack } from "@/test-utils/test-helpers";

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

  it("launches Moss World from FunProjectGroup keycaps while ignoring drags", async () => {
    const openMossWorld = vi.fn();
    const onToggleExpanded = vi.fn();
    const item = createMockFunStack("fun-moss");
    item.card.content.items.push(
      { ...item.card.content.items[0], title: "Second project" },
      { ...item.card.content.items[0], title: "Third project" }
    );

    renderWithDesktopCanvas(
      <CanvasSessionContext.Provider
        value={{
          articleOpen: false,
          articleSource: null,
          canvasVisible: true,
          hasCanvas: true,
          openMossWorld,
        }}
      >
        <FunProjectGroup
          dragDisabled={false}
          isExpanded={false}
          item={item}
          onBringToFront={vi.fn()}
          onPositionUpdate={vi.fn()}
          onToggleExpanded={onToggleExpanded}
          repulsionOffset={{ x: 0, y: 0 }}
          scale={1}
        />
      </CanvasSessionContext.Provider>
    );

    const icon = await screen.findByAltText("Third project");
    const keycap2 = icon.closest('[data-keycap-index="2"]');
    if (!keycap2) {
      throw new Error("Missing third project keycap");
    }
    vi.spyOn(keycap2, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 200, 40, 40)
    );

    // Dragging past 6px must not open Moss World.
    fireEvent.pointerDown(keycap2, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2, {
      button: 0,
      clientX: 140,
      clientY: 220,
    });
    expect(openMossWorld).not.toHaveBeenCalled();

    // Tapping keycap index 2 opens project 2 at its center.
    fireEvent.pointerDown(keycap2, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2, {
      button: 0,
      clientX: 121,
      clientY: 221,
    });
    expect(openMossWorld).toHaveBeenCalledTimes(1);
    expect(openMossWorld.mock.calls[0]?.[0]).toBe(2);
    expect(openMossWorld.mock.calls[0]?.[1]).toEqual({ x: 120, y: 220 });
    expect(onToggleExpanded).not.toHaveBeenCalled();

    // Pressing Enter on the focused card opens project 0.
    const cardButton = screen.getByRole("button", {
      name: "Toggle fun projects",
    });
    fireEvent.keyDown(cardButton, { key: "Enter" });
    expect(openMossWorld).toHaveBeenCalledTimes(2);
    expect(openMossWorld.mock.calls[1]?.[0]).toBe(0);
  });
});
