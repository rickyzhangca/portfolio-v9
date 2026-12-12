import { act, cleanup } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { deskLampAtom } from "@/context/atoms";
import { renderWithDesktopCanvas } from "@/test-utils/render-desktop-canvas";
import { createMockSwagStack } from "@/test-utils/test-helpers";
import { SwagGroup } from "./swag-group";
import { props } from "./swag-group-test-helpers";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await vi.dynamicImportSettled();
});

describe("SwagGroup below-fold sprites", () => {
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
      const { rerender } = renderWithDesktopCanvas(
        <Provider store={store}>
          <TooltipProvider>
            <SwagGroup {...actions} isExpanded={true} />
          </TooltipProvider>
        </Provider>
      );

      expect(observerOptions?.rootMargin).toBe("250px");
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
      renderWithDesktopCanvas(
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
