import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadDesktop = vi.hoisted(() => vi.fn());

vi.mock("@/app-desktop", () => {
  loadDesktop();
  return { DesktopApp: () => <div>Desktop desk</div> };
});

vi.mock("@/app-compact", () => ({
  CompactApp: ({ viewportWidth }: { viewportWidth: number }) => (
    <div>Compact desk at {viewportWidth}px</div>
  ),
}));

const canvasProps = {
  articleOpen: false,
  canvasWindowRef: { current: null },
  mossCoversDesk: false,
  showCanvas: true,
  showMossWorld: false,
  showTimeMachine: false,
};

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("canvas startup", () => {
  it("loads only the compact entry below 640px and keeps its first width", async () => {
    vi.stubGlobal("innerWidth", 639);
    const { renderRootCanvas } = await import("./root-canvas");
    const { rerender } = render(renderRootCanvas(canvasProps));
    await screen.findByText("Compact desk at 639px");

    vi.stubGlobal("innerWidth", 640);
    rerender(renderRootCanvas(canvasProps));
    expect(screen.getByText("Compact desk at 639px")).toBeTruthy();
    expect(loadDesktop).not.toHaveBeenCalled();
  });

  it("loads the desktop entry at 640px", async () => {
    vi.stubGlobal("innerWidth", 640);
    const { renderRootCanvas } = await import("./root-canvas");
    render(renderRootCanvas(canvasProps));
    await screen.findByText("Desktop desk");
    expect(loadDesktop).toHaveBeenCalledOnce();
  });
});
