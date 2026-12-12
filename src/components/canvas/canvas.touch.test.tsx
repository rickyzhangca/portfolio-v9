import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCanvasLayout } from "@/lib/canvas-layout";
import { initialItems } from "@/scenes/home-scene";
import { Canvas } from "./canvas";
import {
  changedViewport,
  pan,
  settle,
  stack,
  transform,
} from "./canvas-test-support";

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
  describe("Canvas on touch screens", () => {
    const originalMatchMedia = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = vi.fn(() => ({
        addEventListener: vi.fn(),
        matches: true,
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it("offers a close button, since touch has no Escape key", () => {
      render(<Canvas initialItems={[stack()]} />);
      expect(screen.queryByText("Close")).toBeNull();
      pan();
      fireEvent.click(screen.getByText("stack"));
      settle();
      expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
      act(() => {
        vi.advanceTimersByTime(400);
      });
      fireEvent.click(screen.getByText("Close"));
      settle();
      expect(screen.getByTestId("stack").dataset.expanded).toBe("false");
      // The camera returns to where the visitor left it.
      expect(transform.current).toEqual(changedViewport);
    });

    it("ignores the tap's replayed click landing on the Close pill as it appears", () => {
      render(<Canvas initialItems={[stack()]} />);
      fireEvent.click(screen.getByText("stack"));
      fireEvent.click(screen.getByText("Close"));
      expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
    });

    it("keeps cards from being dragged so swipes always pan", () => {
      render(<Canvas initialItems={[stack()]} />);
      expect(screen.getByTestId("stack").dataset.dragDisabled).toBe("true");
    });

    it("lets a mouse drag cards", () => {
      window.matchMedia = vi.fn(() => ({
        addEventListener: vi.fn(),
        matches: false,
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;
      render(<Canvas initialItems={[stack()]} />);
      expect(screen.getByTestId("stack").dataset.dragDisabled).toBe("false");
    });

    it("pans vertically only in the single-column layout, except around the focused laptop", () => {
      const macbook = initialItems.find(
        (item) => item.kind === "single" && item.card.kind === "macbook"
      );
      if (!macbook) {
        throw new Error("Missing macbook scene fixture");
      }
      render(
        <Canvas
          initialItems={[macbook, stack()]}
          layout={getCanvasLayout(390)}
        />
      );
      expect(transform.lockAxisX).toBe(true);
      fireEvent.click(screen.getByText("stack"));
      expect(transform.lockAxisX).toBe(true);
      fireEvent.keyDown(window, { key: "Escape" });
      settle();
      fireEvent.click(screen.getByText(macbook.id));
      expect(transform.lockAxisX).toBe(false);
    });

    it("ignores sideways wheel and trackpad movement in the single-column layout", () => {
      render(<Canvas initialItems={[stack()]} layout={getCanvasLayout(390)} />);
      fireEvent.wheel(screen.getByText("stack"), { deltaX: 40, deltaY: 25 });
      expect(transform.current.positionX).toBe(0);
      expect(transform.current.positionY).toBe(-25);
    });

    it("stops scrolling at the end of the single column instead of into empty canvas", () => {
      render(<Canvas initialItems={[stack()]} layout={getCanvasLayout(390)} />);
      fireEvent.wheel(screen.getByText("stack"), { deltaY: 5000 });
      // The folder is 100px tall at y=800; the end margin is 48px.
      expect(transform.current.positionY).toBe(window.innerHeight - 48 - 900);
      fireEvent.wheel(screen.getByText("stack"), { deltaY: -9000 });
      expect(transform.current.positionY).toBe(0);
    });
  });
});
