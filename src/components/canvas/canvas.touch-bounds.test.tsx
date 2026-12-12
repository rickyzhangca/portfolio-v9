import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCanvasLayout } from "@/lib/canvas-layout";
import {
  createMockCard,
  createMockCover,
  createMockStack,
} from "@/test-utils/test-helpers";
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

    it("keeps an opened folder scrollable only across its own cards", () => {
      const folder = createMockStack(
        "stack",
        80,
        1000,
        1,
        createMockCover("cover", 240, 340),
        Array.from({ length: 6 }, (_, index) =>
          createMockCard(`card-${index}`, 350, 400)
        )
      );
      render(<Canvas initialItems={[folder]} layout={getCanvasLayout(390)} />);
      fireEvent.click(screen.getByText("stack"));
      settle();
      const revealed = transform.current.positionY;
      fireEvent.wheel(screen.getByText("stack"), { deltaY: -9000 });
      // Already at the top of the list: nothing above to scroll to.
      expect(transform.current.positionY).toBe(revealed);
      fireEvent.wheel(screen.getByText("stack"), { deltaY: 90_000 });
      expect(transform.current.positionY).toBeLessThan(revealed - 1000);
      expect(transform.current.positionY).toBeGreaterThan(
        -1000 - 6 * 420 - 100
      );
    });

    it("keeps free two-axis panning on the desktop layout", () => {
      render(<Canvas initialItems={[stack()]} />);
      expect(transform.lockAxisX).toBe(false);
      fireEvent.wheel(screen.getByText("stack"), { deltaX: 40, deltaY: 25 });
      expect(transform.current.positionX).toBe(-40);
    });

    it("does not render the close button for a mouse", () => {
      window.matchMedia = vi.fn(() => ({
        addEventListener: vi.fn(),
        matches: false,
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;
      render(<Canvas initialItems={[stack()]} />);
      fireEvent.click(screen.getByText("stack"));
      expect(screen.queryByText("Close")).toBeNull();
    });

    it("slides the camera onto an opened folder with the compact layout", () => {
      const item = createMockStack(
        "stack",
        80,
        200,
        1,
        createMockCover("cover", 240, 340),
        [createMockCard("a", 350, 400)]
      );
      const layout = getCanvasLayout(390);
      render(<Canvas initialItems={[item]} layout={layout} />);
      fireEvent.click(screen.getByText("stack"));
      settle();
      const cardLeft = 80 + 240 + 18;
      // The cover slides out of view and the 350px card is centered.
      expect(
        Math.abs(
          transform.current.positionX + cardLeft - (window.innerWidth - 350) / 2
        )
      ).toBeLessThan(2);
      expect(transform.current.positionY + 200).toBeLessThan(
        layout.autoPanMargin + 1
      );
    });
  });
});
