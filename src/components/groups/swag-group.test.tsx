import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { deskLampAtom } from "@/context/atoms";
import { createMockSwagStack } from "@/test-utils/test-helpers";
import { SWAG_RETURN_MS, SwagGroup } from "./swag-group";

const item = {
  ...createMockSwagStack("swag", 10, 20),
  swags: Array.from({ length: 12 }, (_, i) => ({
    src: `/swag-${i}.webp`,
    label: `Swag ${i}`,
    caption: `Caption ${i}`,
    // Every other one lies in the window's pile.
    isTextFree: i % 2 === 0,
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
  it("keeps packed stickers in the bag and exposes all items on expansion", () => {
    const actions = props();
    const { rerender } = render(<SwagGroup {...actions} isExpanded={false} />, {
      wrapper: Providers,
    });
    // The bag draws the packed pile itself; no sticker buttons are mounted.
    expect(screen.queryAllByRole("img")).toHaveLength(0);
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
      vi.advanceTimersByTime(SWAG_RETURN_MS + 50);
    });
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  it("slides the top of the pile out of the parted zip while a mouse hovers the bag", () => {
    render(<SwagGroup {...props()} isExpanded={false} />, {
      wrapper: Providers,
    });
    const cover = screen.getByRole("button", {
      name: "Toggle swag collection",
    });
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    // Not while the pointer that toggled is still there.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    fireEvent.pointerMove(cover, { pointerType: "mouse" });
    // The pile's topmost three: the last text-free stickers.
    expect(
      screen.getAllByRole("img").map((image) => image.getAttribute("src"))
    ).toEqual(["/swag-6.webp", "/swag-8.webp", "/swag-10.webp"]);
    fireEvent.pointerLeave(cover, { pointerType: "mouse" });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryAllByRole("img")).toHaveLength(0);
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

  it("preloads labels once the page goes idle, so stickers pour out labelled", async () => {
    vi.useRealTimers();
    const actions = props();
    const { rerender } = render(<SwagGroup {...actions} isExpanded={false} />, {
      wrapper: Providers,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    rerender(<SwagGroup {...actions} isExpanded={true} />);
    expect(
      document.querySelectorAll('[data-slot="tooltip-trigger"]')
    ).toHaveLength(12);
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

  it("shares one tooltip across stickers on hover, focus, click, and collapse", async () => {
    vi.useRealTimers();
    const actions = props();
    const { rerender } = render(<SwagGroup {...actions} isExpanded={true} />, {
      wrapper: Providers,
    });
    const first = await screen.findByRole("button", { name: "Swag 0" });
    const second = screen.getByRole("button", { name: "Swag 1" });

    expect(
      document.querySelectorAll('[data-slot="tooltip-popup"]')
    ).toHaveLength(0);

    fireEvent.pointerEnter(first, { pointerType: "mouse" });
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 0");
      expect(popups[0].textContent).toContain("Caption 0");
    });

    fireEvent.pointerLeave(first, { pointerType: "mouse" });
    fireEvent.pointerEnter(second, { pointerType: "mouse" });
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 1");
    });

    fireEvent.pointerLeave(second, { pointerType: "mouse" });
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    fireEvent.focus(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );

    fireEvent.click(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    fireEvent.focus(second);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );

    rerender(<SwagGroup {...actions} isExpanded={false} />);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );
  });

  it("toggles the shared tooltip on touch tap and closes on outside tap", async () => {
    vi.useRealTimers();
    render(<SwagGroup {...props()} isExpanded={true} />, {
      wrapper: Providers,
    });
    const first = await screen.findByRole("button", { name: "Swag 0" });
    const second = screen.getByRole("button", { name: "Swag 1" });

    // Tap first sticker: synthetic click after pointerUp must not close it.
    fireEvent.pointerDown(first, { pointerType: "touch" });
    fireEvent.focus(first);
    fireEvent.pointerUp(first, { pointerType: "touch" });
    fireEvent.click(first);
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 0");
    });

    // Tap second sticker: outside pointerdown closes first, pointerUp opens second.
    fireEvent.pointerDown(second, { pointerType: "touch" });
    fireEvent.focus(second);
    fireEvent.pointerUp(second, { pointerType: "touch" });
    fireEvent.click(second);
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 1");
    });

    // Tap same sticker again: toggles closed.
    fireEvent.pointerDown(second, { pointerType: "touch" });
    fireEvent.pointerUp(second, { pointerType: "touch" });
    fireEvent.click(second);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    // Re-open and dismiss with an outside touch tap.
    fireEvent.pointerDown(first, { pointerType: "touch" });
    fireEvent.pointerUp(first, { pointerType: "touch" });
    fireEvent.click(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );
  });

  it("defers below-fold LampSprite canvases until observed and cleans up on collapse", () => {
    const largeItem = {
      ...createMockSwagStack("swag-large", 10, 20),
      swags: Array.from({ length: 60 }, (_, i) => ({
        src: `/large-swag-${i}.webp`,
        label: `Large Swag ${i}`,
      })),
    };
    const store = createStore();
    store.set(deskLampAtom, true);

    const observed = new Set<Element>();
    const unobserved: Element[] = [];
    const disconnect = vi.fn();
    let observerCallback: IntersectionObserverCallback | null = null;
    let observerOptions: IntersectionObserverInit | undefined;

    function FakeIntersectionObserver(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      observerCallback = callback;
      observerOptions = options;
      return {
        root: null,
        rootMargin: "250px",
        thresholds: [0],
        observe(target: Element) {
          observed.add(target);
        },
        unobserve(target: Element) {
          observed.delete(target);
          unobserved.push(target);
        },
        disconnect() {
          observed.clear();
          disconnect();
        },
        takeRecords: () => [],
      };
    }

    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    try {
      const actions = { ...props(), item: largeItem };
      const { rerender } = render(
        <Provider store={store}>
          <TooltipProvider>
            <SwagGroup {...actions} isExpanded={true} />
          </TooltipProvider>
        </Provider>
      );

      expect(observerOptions?.rootMargin).toBe("250px");
      // Rows 0..6 (6 columns * 7 rows = 42) mount immediately; rows > 6 wait.
      expect(observed.size).toBe(18);
      expect(
        document.querySelectorAll("[data-swag-index] canvas")
      ).toHaveLength(42);

      const node42 = document.querySelector<HTMLElement>(
        '[data-swag-index="42"]'
      );
      const node43 = document.querySelector<HTMLElement>(
        '[data-swag-index="43"]'
      );
      expect(node42).not.toBeNull();
      expect(node43).not.toBeNull();

      act(() => {
        observerCallback?.(
          [
            {
              isIntersecting: true,
              target: node42 as Element,
            } as IntersectionObserverEntry,
            {
              isIntersecting: true,
              target: node43 as Element,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver
        );
      });

      expect(
        document.querySelectorAll("[data-swag-index] canvas")
      ).toHaveLength(44);
      expect(unobserved).toContain(node42);
      expect(unobserved).toContain(node43);

      rerender(
        <Provider store={store}>
          <TooltipProvider>
            <SwagGroup {...actions} isExpanded={false} />
          </TooltipProvider>
        </Provider>
      );
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(
        document.querySelectorAll("[data-swag-index] canvas")
      ).toHaveLength(42);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to mounting all LampSprite canvases when IntersectionObserver is unavailable", () => {
    const largeItem = {
      ...createMockSwagStack("swag-fallback", 10, 20),
      swags: Array.from({ length: 48 }, (_, i) => ({
        src: `/fallback-swag-${i}.webp`,
        label: `Fallback Swag ${i}`,
      })),
    };
    const store = createStore();
    store.set(deskLampAtom, true);

    vi.stubGlobal("IntersectionObserver", undefined);
    try {
      const actions = { ...props(), item: largeItem };
      render(
        <Provider store={store}>
          <TooltipProvider>
            <SwagGroup {...actions} isExpanded={true} />
          </TooltipProvider>
        </Provider>
      );
      expect(
        document.querySelectorAll("[data-swag-index] canvas")
      ).toHaveLength(48);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
