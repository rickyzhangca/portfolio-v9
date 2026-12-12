import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CanvasSessionContext } from "@/context/canvas-session";
import { createMockFunStack } from "@/test-utils/test-helpers";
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

  it("cancels a measured correction queued just before pointer input", () => {
    render(<Canvas initialItems={[createMockFunStack("fun", 1400, 500)]} />);
    fireEvent.click(screen.getByText("fun"));
    settle();
    const original = { ...transform.current };
    act(() => transform.measureContent?.("fun", 1800));
    fireEvent.pointerDown(screen.getByText("fun"));
    settle();
    expect(transform.current).toEqual(original);
  });

  it("preserves the return position when only measured bounds require panning", () => {
    render(<Canvas initialItems={[createMockFunStack("fun", 40, 40)]} />);
    fireEvent.click(screen.getByText("fun"));
    settle();
    expect(transform.setTransform).not.toHaveBeenCalled();
    act(() => transform.measureContent?.("fun", 1800));
    settle();
    expect(transform.current.positionY).toBe(0);
    expect(transform.setTransform).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    settle();
    expect(transform.current).toEqual({
      positionX: 0,
      positionY: 0,
      scale: 1,
    });
  });

  it("refines measured fun content once and restores the original viewport", () => {
    render(<Canvas initialItems={[createMockFunStack("fun", 1400, 500)]} />);
    fireEvent.click(screen.getByText("fun"));
    settle();
    const estimated = { ...transform.current };
    act(() => transform.measureContent?.("fun", 1800));
    settle();
    expect(transform.current.positionY).toBe(40 - 500);
    expect(transform.current.positionY).not.toBe(estimated.positionY);
    const calls = transform.setTransform.mock.calls.length;
    act(() => transform.measureContent?.("fun", 2400));
    settle();
    expect(transform.setTransform).toHaveBeenCalledTimes(calls);
    fireEvent.keyDown(document, { key: "Escape" });
    settle();
    expect(transform.current).toEqual({
      positionX: 0,
      positionY: 0,
      scale: 1,
    });
  });

  it.each(["wheel", "pointer", "resize", "close", "switch"])(
    "does not steal the viewport after %s while layout is pending",
    (intent) => {
      render(
        <Canvas
          initialItems={[createMockFunStack("fun", 1400, 500), stack()]}
        />
      );
      fireEvent.click(screen.getByText("fun"));
      settle();
      switch (intent) {
        case "wheel":
          fireEvent.wheel(screen.getByText("fun"), { deltaY: 120 });
          break;
        case "pointer":
          fireEvent.pointerDown(screen.getByText("fun"));
          break;
        case "resize":
          fireEvent(window, new Event("resize"));
          break;
        case "close":
          fireEvent.keyDown(document, { key: "Escape" });
          break;
        case "switch":
          fireEvent.click(screen.getByText("stack"));
          break;
        default:
          throw new Error("Unexpected intent");
      }
      settle();
      const position = { ...transform.current };
      const calls = transform.setTransform.mock.calls.length;
      act(() => transform.measureContent?.("fun", 1800));
      settle();
      expect(transform.current).toEqual(position);
      expect(transform.setTransform).toHaveBeenCalledTimes(calls);
    }
  );
});
