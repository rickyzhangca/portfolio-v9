import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { CanvasSessionContext } from "@/context/canvas-session";
import { mossProjects } from "@/scenes/data/moss-projects";
import {
  createMockFunStack,
  renderWithProviders,
} from "@/test-utils/test-helpers";

const pauseLampMock = vi.hoisted(() => vi.fn());
const createMossRendererMock = vi.hoisted(() => vi.fn());
const captureDeskSnapshotMock = vi.hoisted(() =>
  vi.fn(() => document.createElement("canvas"))
);

vi.mock("@/components/lighting/desk-lamp", () => ({
  pauseLamp: pauseLampMock,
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

  it("renders the initial station in the HUD with links, stats, and pauses the desk lamp", async () => {
    const onRequestClose = vi.fn();
    const { unmount } = render(
      <MossWorld initialIndex={2} onRequestClose={onRequestClose} />
    );

    const [, , project] = mossProjects;
    expect(screen.getByText(project.title)).not.toBeNull();
    expect(screen.getByText(project.status)).not.toBeNull();
    expect(screen.getByText(project.summary)).not.toBeNull();
    expect(screen.getByText(project.stats ?? "")).not.toBeNull();
    expect(screen.getByText("03 / 09")).not.toBeNull();

    const primaryLink = screen.getByRole("link", {
      name: new RegExp(project.primaryLink.label, "u"),
    });
    expect(primaryLink.getAttribute("href")).toBe(project.primaryLink.url);
    expect(primaryLink.getAttribute("target")).toBe("_blank");

    const secondaryLink = screen.getByRole("link", {
      name: new RegExp(project.secondaryLink?.label ?? "", "u"),
    });
    expect(secondaryLink.getAttribute("href")).toBe(
      project.secondaryLink?.url ?? ""
    );

    await waitFor(() => {
      expect(document.querySelector("[data-moss-fallback]")).not.toBeNull();
    });

    expect(pauseLampMock).toHaveBeenCalledWith(true, "moss-world");
    unmount();
    expect(pauseLampMock).toHaveBeenCalledWith(false, "moss-world");
  });

  it("steps between stations via HUD buttons, arrow keys, and digit keys", () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={0} onRequestClose={onRequestClose} />);

    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();
    expect(screen.getByText("01 / 09")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Next project" }));
    expect(screen.getByText(mossProjects[1].title)).not.toBeNull();
    expect(screen.getByText("02 / 09")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Previous project" }));
    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();

    // Wraps backward from station 1 to station 9.
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText(mossProjects[8].title)).not.toBeNull();
    expect(screen.getByText("09 / 09")).not.toBeNull();

    // Digit keys jump directly to a station.
    fireEvent.keyDown(window, { key: "8" });
    expect(screen.getByText(mossProjects[7].title)).not.toBeNull();
    expect(screen.getByText("08 / 09")).not.toBeNull();
  });

  it("switches project slides from the HUD tabs and updates the fallback screen", async () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={7} onRequestClose={onRequestClose} />);

    await waitFor(() => {
      expect(
        document.querySelector("[data-moss-fallback-screen]")
      ).not.toBeNull();
    });

    const firstTab = screen.getByRole("tab", { name: "Actual size wrapper" });
    const secondTab = screen.getByRole("tab", {
      name: "Default Figma Mirror fit",
    });

    expect(firstTab.getAttribute("aria-selected")).toBe("true");
    expect(secondTab.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(secondTab);

    expect(firstTab.getAttribute("aria-selected")).toBe("false");
    expect(secondTab.getAttribute("aria-selected")).toBe("true");
    expect(
      screen.getByAltText("Mirror Actual Size — Default Figma Mirror fit")
    ).not.toBeNull();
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

  it("launches Moss World from FunProjectGroup keycaps while ignoring drags", () => {
    const openMossWorld = vi.fn();
    const onToggleExpanded = vi.fn();
    const item = createMockFunStack("fun-moss");
    item.card.content.items.push(
      { ...item.card.content.items[0], title: "Second project" },
      { ...item.card.content.items[0], title: "Third project" }
    );

    const { container } = renderWithProviders(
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

    const keycap2 = container.querySelector<HTMLElement>(
      '[data-keycap-index="2"]'
    );
    expect(keycap2).not.toBeNull();
    vi.spyOn(keycap2 as HTMLElement, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 200, 40, 40)
    );

    // Dragging past 6px must not open Moss World.
    fireEvent.pointerDown(keycap2 as HTMLElement, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2 as HTMLElement, {
      button: 0,
      clientX: 140,
      clientY: 220,
    });
    expect(openMossWorld).not.toHaveBeenCalled();

    // Tapping keycap index 2 opens station 2 at its center.
    fireEvent.pointerDown(keycap2 as HTMLElement, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2 as HTMLElement, {
      button: 0,
      clientX: 121,
      clientY: 221,
    });
    expect(openMossWorld).toHaveBeenCalledTimes(1);
    expect(openMossWorld.mock.calls[0]?.[0]).toBe(2);
    expect(openMossWorld.mock.calls[0]?.[1]).toEqual({ x: 120, y: 220 });
    expect(onToggleExpanded).not.toHaveBeenCalled();

    // Pressing Enter on the focused card opens station 0.
    const cardButton = screen.getByRole("button", {
      name: "Toggle fun projects",
    });
    fireEvent.keyDown(cardButton, { key: "Enter" });
    expect(openMossWorld).toHaveBeenCalledTimes(2);
    expect(openMossWorld.mock.calls[1]?.[0]).toBe(0);
  });
});
