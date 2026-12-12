import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CanvasSessionContext } from "@/context/canvas-session";
import { Canvas } from "./canvas";
import { settle, stack, transform } from "./canvas-test-support";

vi.mock("react-zoom-pan-pinch", async () => {
  const { zoomPanMock } = await import("./canvas-test-support");
  return zoomPanMock;
});
vi.mock("@/lib/auto-pan", async (original) => {
  const actual = await original<typeof import("@/lib/auto-pan")>();
  return {
    ...actual,
    getAutoPanTarget: vi.fn(actual.getAutoPanTarget),
    getSwagStackAutoPanTarget: vi.fn(actual.getSwagStackAutoPanTarget),
  };
});
vi.mock("./canvas-item", async () => {
  const { canvasItemMock } = await import("./canvas-test-support");
  return { CanvasItemRenderer: canvasItemMock.CanvasItemRenderer };
});
vi.mock("./canvas-controls", () => ({
  CanvasControls: () => null,
}));
vi.mock("@/components/about/about-modal", async () => {
  const { modalMocks } = await import("./canvas-test-support");
  return { AboutModal: modalMocks.AboutModal };
});
vi.mock("@/components/resume/resume-modal", async () => {
  const { modalMocks } = await import("./canvas-test-support");
  return { ResumeModal: modalMocks.ResumeModal };
});
vi.mock("@/components/articles/article-modal", async () => {
  const { modalMocks } = await import("./canvas-test-support");
  return { ArticleModal: modalMocks.ArticleModal };
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  transform.current = { positionX: 0, positionY: 0, scale: 1 };
  transform.setTransform.mockImplementation(
    (positionX: number, positionY: number, scale: number) => {
      transform.current = { positionX, positionY, scale };
      transform.onTransformed?.({ state: transform.current });
    }
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Canvas interaction contracts", () => {
  it("fades individual controls for Moss flight without hiding their ancestor", () => {
    const scene = (mossWorldOpen: boolean) => (
      <CanvasSessionContext.Provider
        value={{
          articleOpen: false,
          articleSource: null,
          canvasVisible: !mossWorldOpen,
          hasCanvas: true,
          mossWorldOpen,
        }}
      >
        <Canvas initialItems={[]} />
      </CanvasSessionContext.Provider>
    );
    const { container, rerender } = render(scene(false));
    const chrome = container.querySelector(".canvas-entrance-chrome");
    expect(chrome?.hasAttribute("data-controls-hidden")).toBe(false);
    rerender(scene(true));
    expect(chrome?.hasAttribute("data-controls-hidden")).toBe(true);
    expect(chrome?.classList.contains("invisible")).toBe(false);
    expect(chrome?.hasAttribute("inert")).toBe(true);
    rerender(scene(false));
    expect(chrome?.hasAttribute("data-controls-hidden")).toBe(false);
  });

  it.each(["wheel", "pointer", "resize"])(
    "cancels queued folder auto-pan after %s input",
    (intent) => {
      render(<Canvas initialItems={[stack()]} />);
      const cover = screen.getByText("stack");
      fireEvent.click(cover);
      expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
      switch (intent) {
        case "wheel":
          fireEvent.wheel(cover, { deltaY: 120 });
          break;
        case "pointer":
          fireEvent.pointerDown(cover);
          break;
        case "resize":
          fireEvent(window, new Event("resize"));
          break;
        default:
          throw new Error("Unexpected intent");
      }
      settle();
      expect(transform.setTransform.mock.calls).toEqual(
        intent === "wheel" ? [[0, -120, 1, 0]] : []
      );
    }
  );
});
