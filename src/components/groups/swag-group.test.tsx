import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createMockSwagStack } from "@/test-utils/test-helpers";
import { SwagGroup } from "./swag-group";

const item = {
  ...createMockSwagStack("swag", 10, 20),
  swags: Array.from({ length: 12 }, (_, i) => ({
    src: `/swag-${i}.webp`,
    label: `Swag ${i}`,
    caption: `Caption ${i}`,
  })),
};
const props = () => ({
  item,
  scale: 1,
  dragDisabled: false,
  repulsionOffset: { x: 0, y: 0 },
  onBringToFront: vi.fn(),
  onToggleExpanded: vi.fn(),
  onPositionUpdate: vi.fn(),
  onDragStart: vi.fn(),
  onDragEnd: vi.fn(),
  onCardHeightMeasured: vi.fn(),
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const Providers = ({ children }: { children: React.ReactNode }) => (
  <Provider>
    <TooltipProvider>{children}</TooltipProvider>
  </Provider>
);

describe("SwagGroup", () => {
  it("limits collapsed previews to six and exposes all items on expansion", () => {
    const actions = props();
    const { rerender } = render(<SwagGroup {...actions} isExpanded={false} />, {
      wrapper: Providers,
    });
    expect(screen.getAllByRole("img")).toHaveLength(6);
    const cover = screen.getByRole("button", {
      name: "Toggle swag collection",
    });
    fireEvent.keyDown(cover, { key: "Enter" });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
    rerender(<SwagGroup {...actions} isExpanded={true} />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getAllByRole("img")).toHaveLength(12);
    expect(cover.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen
        .getAllByRole("img")
        .every((image) => image.getAttribute("loading") === "lazy")
    ).toBe(true);
    rerender(<SwagGroup {...actions} isExpanded={false} />);
    // Items remain mounted briefly to glide back in, then unmount after SWAG_RETURN_MS.
    expect(screen.getAllByRole("img")).toHaveLength(12);
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(screen.getAllByRole("img")).toHaveLength(6);
  });

  it("renders swag before the tooltip module loads, then upgrades it", async () => {
    vi.useRealTimers();
    render(<SwagGroup {...props()} isExpanded={true} />, {
      wrapper: Providers,
    });
    expect(screen.getAllByRole("img")).toHaveLength(12);
    await screen.findAllByRole("button", { name: "Swag 0" });
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-trigger"]')
      ).toHaveLength(12)
    );
    expect(screen.getAllByRole("img")).toHaveLength(12);
  });

  it("upgrades collapsed swag to labels only after the page goes idle", async () => {
    vi.useRealTimers();
    render(<SwagGroup {...props()} isExpanded={false} />, {
      wrapper: Providers,
    });
    expect(
      document.querySelectorAll('[data-slot="tooltip-trigger"]')
    ).toHaveLength(0);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-trigger"]')
      ).toHaveLength(6)
    );
    expect(screen.getAllByRole("img")).toHaveLength(6);
  });

  it("handles cover click, cancellation and dragging independently", () => {
    const actions = props();
    render(<SwagGroup {...actions} isExpanded={false} />, {
      wrapper: Providers,
    });
    const cover = screen.getByRole("button", {
      name: "Toggle swag collection",
    });
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(cover);
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 50, clientY: 70 });
    fireEvent.mouseUp(window);
    expect(actions.onPositionUpdate).toHaveBeenCalledWith({ x: 50, y: 80 });
    expect(actions.onDragEnd).toHaveBeenCalledTimes(1);
  });

  it("ignores late worker relaxation offsets while already expanded", () => {
    const handlers: Array<(event: MessageEvent) => void> = [];
    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage() {
        if (this.onmessage) {
          handlers.push(this.onmessage);
        }
      }
      terminate() {
        // no-op
      }
    }
    vi.stubGlobal("Worker", FakeWorker);
    try {
      const actions = props();
      render(<SwagGroup {...actions} isExpanded={true} />, {
        wrapper: Providers,
      });
      const first = document.querySelector<HTMLElement>(
        '[data-swag-index="0"]'
      );
      expect(first).not.toBeNull();
      const before = first?.style.transform;
      expect(handlers).toHaveLength(1);
      act(() => {
        handlers[0]({
          data: {
            offsets: Array.from({ length: 12 }, () => ({
              dRotate: 3,
              dx: 16,
              dy: 16,
            })),
          },
        } as MessageEvent);
        vi.advanceTimersByTime(500);
      });
      expect(first?.style.transform).toBe(before);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
