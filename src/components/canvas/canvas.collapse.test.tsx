import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialItems } from "@/scenes/home-scene";
import { createMockSingle } from "@/test-utils/test-helpers";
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
  it("does not collapse on an inside click or a drag that returns to its start", () => {
    render(<Canvas initialItems={[stack()]} />);
    fireEvent.click(screen.getByText("stack"));
    fireEvent.pointerDown(screen.getByText("stack"), {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    fireEvent.pointerUp(screen.getByText("stack"), {
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
    fireEvent.pointerDown(document.body, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    fireEvent.pointerMove(document.body, {
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });
    fireEvent.pointerUp(document.body, {
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
    fireEvent.pointerDown(document.body, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    fireEvent.pointerUp(document.body, {
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    expect(screen.getByTestId("stack").dataset.expanded).toBe("false");
  });

  it.each(["about", "resume"] as const)(
    "locks panning and background interactions for %s",
    async (kind) => {
      const item =
        kind === "resume"
          ? createMockSingle("document")
          : createMockSingle("document", 0, 0, 1, {
              content: {},
              id: "about",
              kind: "about",
              size: { height: 100, width: 100 },
            });
      render(<Canvas initialItems={[item, stack()]} />);
      fireEvent.click(screen.getByText("document"));
      expect(transform.panDisabled).toBe(true);
      expect(screen.getByTestId("stack").dataset.dragDisabled).toBe("true");
      fireEvent.click(screen.getByText("stack"));
      expect(screen.getByTestId("stack").dataset.expanded).toBe("false");
      await act(async () => {
        await vi.dynamicImportSettled();
      });
      fireEvent.click(screen.getByText(`Close ${kind}`));
      expect(transform.panDisabled).toBe(false);
    }
  );

  it("keeps a mounted scene on parent rerender and cancels scheduled work on unmount", () => {
    const { rerender, unmount } = render(<Canvas initialItems={[stack()]} />);
    fireEvent.click(screen.getByText("Move stack"));
    rerender(<Canvas initialItems={[stack()]} />);
    expect(screen.getByTestId("stack").dataset.position).toBe("123,456");
    fireEvent.click(screen.getByText("stack"));
    unmount();
    settle();
    expect(transform.setTransform).not.toHaveBeenCalled();
  });

  it("marks only the time machine car obscured when another item opens, focuses, or drags", () => {
    render(<Canvas initialItems={initialItems} />);
    const timecar = screen.getByTestId("timecar-item");
    const streetmap = screen.getByTestId("streetmap-item");
    expect(timecar.dataset.obscured).toBe("false");
    expect(streetmap.dataset.obscured).toBe("false");

    // Dragging the car itself leaves it unobscured; dragging another item obscures it.
    fireEvent.mouseDown(screen.getByText("Drag timecar-item"));
    expect(timecar.dataset.obscured).toBe("false");
    fireEvent.mouseUp(screen.getByText("Drag timecar-item"));
    fireEvent.mouseDown(screen.getByText("Drag streetmap-item"));
    expect(timecar.dataset.obscured).toBe("true");
    expect(streetmap.dataset.obscured).toBe("false");
    fireEvent.mouseUp(screen.getByText("Drag streetmap-item"));
    expect(timecar.dataset.obscured).toBe("false");

    // Focusing the street map or MacBook, or expanding a stack, obscures the car.
    fireEvent.click(screen.getByText("streetmap-item"));
    expect(timecar.dataset.obscured).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(timecar.dataset.obscured).toBe("false");

    fireEvent.click(screen.getByText("macbook-item"));
    expect(timecar.dataset.obscured).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(timecar.dataset.obscured).toBe("false");

    fireEvent.click(screen.getByText("swag-stack"));
    expect(timecar.dataset.obscured).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(timecar.dataset.obscured).toBe("false");
  });
});
