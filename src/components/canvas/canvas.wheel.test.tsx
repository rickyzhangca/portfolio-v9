import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fanConfigAtom } from "@/context/atoms";
import { getAutoPanTarget, getSwagStackAutoPanTarget } from "@/lib/auto-pan";
import { initialItems } from "@/scenes/home-scene";
import {
  createMockFunStack,
  createMockSingle,
  createMockSwagStack,
} from "@/test-utils/test-helpers";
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
  it("normalizes wheel units and commits the resulting position", () => {
    render(<Canvas initialItems={[stack()]} />);
    fireEvent.wheel(screen.getByText("stack"), {
      deltaMode: 1,
      deltaX: 2,
      deltaY: 3,
    });
    expect(transform.current).toEqual({
      positionX: -32,
      positionY: -48,
      scale: 1,
    });
    fireEvent.wheel(screen.getByText("stack"), {
      deltaMode: 2,
      deltaX: 1,
      deltaY: 1,
    });
    expect(transform.current.positionY).toBe(-48 - window.innerHeight);
    fireEvent.wheel(screen.getByText("stack"), {
      deltaMode: 0,
      deltaX: 10,
      deltaY: 15,
    });
    expect(transform.current.positionX).toBe(-32 - window.innerWidth - 10);
  });

  it("locks canvas wheel gestures while leaving normal modal scrolling alone", async () => {
    render(<Canvas initialItems={[createMockSingle("resume")]} />);
    fireEvent.click(screen.getByText("resume"));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const closeButton = screen.getByText("Close resume");
    const wheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 10,
    });
    // happy-dom's WheelEvent does not populate modifier keys from its initializer.
    Object.defineProperty(wheel, "ctrlKey", { value: true });
    expect(fireEvent(closeButton, wheel)).toBe(false);
    expect(fireEvent.wheel(closeButton, { deltaY: 10 })).toBe(true);
    expect(transform.setTransform).not.toHaveBeenCalled();
  });

  it("restores focused cards and keeps Escape priority on expanded stacks", () => {
    const macbook = initialItems.find(
      (item) => item.kind === "single" && item.card.kind === "macbook"
    );
    if (!macbook) {
      throw new Error("Missing macbook scene fixture");
    }
    const fun = createMockFunStack("fun", 1800, 1000);
    render(<Canvas initialItems={[macbook, fun]} />);
    pan();
    fireEvent.click(screen.getByText(macbook.id));
    settle();
    expect(screen.getByTestId(macbook.id).dataset.focused).toBe("true");
    fireEvent.click(screen.getByText("fun"));
    settle();
    expect(screen.getByTestId("fun").dataset.expanded).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    settle();
    expect(screen.getByTestId("fun").dataset.expanded).toBe("false");
    expect(screen.getByTestId(macbook.id).dataset.focused).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    settle();
    expect(screen.getByTestId(macbook.id).dataset.focused).toBe("false");
    expect(transform.current).toEqual(changedViewport);
    fireEvent.click(screen.getByText(macbook.id));
    settle();
    fireEvent.click(screen.getByText(macbook.id));
    settle();
    expect(transform.current).toEqual(changedViewport);
  });
  it("uses the current fan configuration, including swag geometry", () => {
    const store = createStore();
    const swag = createMockSwagStack("swag", 1800, 800);
    render(
      <Provider store={store}>
        <Canvas initialItems={[stack(), swag]} />
      </Provider>
    );
    const nextConfig = { ...store.get(fanConfigAtom), expandGapPx: 50 };
    act(() => store.set(fanConfigAtom, nextConfig));
    fireEvent.click(screen.getByText("stack"));
    expect(vi.mocked(getAutoPanTarget).mock.calls.at(-1)?.[1]).toEqual(
      nextConfig
    );
    fireEvent.click(screen.getByText("swag"));
    expect(vi.mocked(getSwagStackAutoPanTarget).mock.calls.at(-1)?.[4]).toEqual(
      nextConfig
    );
  });

  it("restores the viewport on Escape and ignores cancelled outside gestures", () => {
    render(<Canvas initialItems={[stack()]} />);
    pan();
    fireEvent.click(screen.getByText("stack"));
    settle();
    expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
    fireEvent.pointerDown(document.body, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    fireEvent.pointerCancel(document.body, { pointerId: 1 });
    fireEvent.pointerUp(document.body, {
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    });
    expect(screen.getByTestId("stack").dataset.expanded).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    settle();
    expect(screen.getByTestId("stack").dataset.expanded).toBe("false");
    expect(transform.current).toEqual(changedViewport);
  });
});
