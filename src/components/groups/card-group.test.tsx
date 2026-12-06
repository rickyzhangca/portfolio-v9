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
import { CoverCard } from "@/cards/cover/cover-card";
import { FolderCoverCard } from "@/cards/folder-cover/folder-cover-card";
import { ProjectCard } from "@/cards/project/project-card";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import { deskLampAtom } from "@/context/atoms";
import { ItemEntranceContext } from "@/context/canvas-entrance";
import { COLLAPSED_POSITIONS } from "@/lib/card-layout";
import { FOLDER_CANVAS_MARGIN } from "@/lib/folder-shape";
import {
  githubStack,
  mintlifyStack,
  mosaicStack,
  rbcStack,
  wealthsimpleStack,
} from "@/scenes/data/companies";
import { writingStack as realWritingStack } from "@/scenes/data/writing";
import {
  createMockCard,
  createMockStack,
  createMockStickyNote,
} from "@/test-utils/test-helpers";
import type { CanvasStackItem } from "@/types/canvas";
import { CardStack } from "./card-group";

const stack = createMockStack("company", 20, 30, 1, undefined, [
  createMockCard("one"),
  createMockCard("two"),
  createMockCard("three"),
  createMockStickyNote("note"),
]);
if (stack.cover.kind === "cover") {
  stack.cover.content.logo = "/logo.svg";
}
for (const card of stack.stack) {
  if (card.kind === "project") {
    card.content.image = "/project.webp";
  }
}
const callbacks = () => ({
  onBringToFront: vi.fn(),
  onCardHeightMeasured: vi.fn(),
  onDragEnd: vi.fn(),
  onDragStart: vi.fn(),
  onPositionUpdate: vi.fn(),
  onToggleExpanded: vi.fn(),
});
const ROTATE_Y_DEG_RE = /rotateY\((-?[\d.]+)deg\)/u;

const base = {
  dragDisabled: false,
  repulsionOffset: { x: 0, y: 0 },
  scale: 1,
  stack,
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CardStack", () => {
  beforeEach(() => vi.useFakeTimers());
  it("mounts its papers tucked in the folder, so they rise with it", () => {
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <ItemEntranceContext.Provider value={{ delayMs: 200, started: false }}>
          <CardStack {...base} {...actions} isExpanded={false} />
        </ItemEntranceContext.Provider>
      </Provider>
    );
    const card = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="one"] > div'
    );
    expect(card?.style.opacity).toBe("1");
  });

  it("starts cards beyond the collapsed pair in the stack before they fan out", () => {
    const actions = callbacks();
    const { container, rerender } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(
      container.querySelector('[data-repulsion-card-id="three"]')
    ).toBeNull();
    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded />
      </Provider>
    );
    const third = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="three"] > div'
    );
    const [, stacked] = COLLAPSED_POSITIONS;
    expect(third?.style.transform).toContain(`translateX(${stacked.x}px)`);
    expect(third?.style.transform).toContain(`translateY(${stacked.y}px)`);
    expect(third?.style.opacity).toBe("1");
  });

  it("renders previews with lazy images and exposes keyboard expansion", () => {
    const actions = callbacks();
    const { rerender } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    expect(cover.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(cover, { key: "Enter" });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={true} />
      </Provider>
    );
    expect(cover.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen
        .getAllByRole("img", { name: "Test" })
        .every((image) => image.getAttribute("loading") === "lazy")
    ).toBe(true);
    fireEvent.keyDown(cover, { key: " " });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(2);
  });

  it("toggles a click, but not a cancelled pointer or a moved gesture", () => {
    const actions = callbacks();
    render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(cover);
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 100, clientY: 100 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("commits dragged coordinates and releases the parent panning lock", () => {
    const actions = callbacks();
    const { unmount } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    fireEvent.mouseDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 40, clientY: 50 });
    fireEvent.mouseUp(window);
    expect(actions.onBringToFront).toHaveBeenCalledTimes(1);
    expect(actions.onPositionUpdate).toHaveBeenCalledWith({ x: 50, y: 70 });
    expect(actions.onDragEnd).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not schedule rearrangement tracking when unmounted during a drag", () => {
    const actions = callbacks();
    const { unmount } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.mouseDown(
      screen.getByRole("button", { name: "Toggle Test Company" }),
      { button: 0, clientX: 10, clientY: 10 }
    );
    fireEvent.mouseMove(window, { clientX: 40, clientY: 50 });
    unmount();
    expect(actions.onDragEnd).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("holds a closed company folder hover peek steadily past 200ms and releases on hover end", async () => {
    vi.useRealTimers();
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    const card0 = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="one"] > div'
    );
    // Wait for initial entrance + post-toggle peek lock window (700ms).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
    });
    await waitFor(() =>
      expect(card0?.style.transform).toContain("translateX(24px)")
    );
    fireEvent.pointerEnter(cover, { pointerType: "mouse" });
    // The cover opens on its spine and the card slides straight out right.
    const coverOpen =
      container.querySelector<HTMLElement>("[data-folder-open]");
    await waitFor(() => {
      expect(card0?.style.transform).toContain("translateX(54px)");
      expect(card0?.style.transform).toContain("translateY(16px)");
      const tilt = ROTATE_Y_DEG_RE.exec(coverOpen?.style.transform ?? "");
      expect(Number(tilt?.[1])).toBeCloseTo(-10, 1);
    });
    // Must stay held past the old 200ms twitch timeout while still hovered.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(card0?.style.transform).toContain("translateX(54px)");
    expect(card0?.style.transform).toContain("translateY(16px)");
    // Releasing hover smoothly returns to resting tucked pose.
    fireEvent.pointerLeave(cover, { pointerType: "mouse" });
    await waitFor(() => {
      expect(card0?.style.transform).toContain("translateX(24px)");
      expect(card0?.style.transform).toContain("translateY(16px)");
    });
  });

  it("flings the cover wide on opening, rests ajar, and lifts it on hover", async () => {
    vi.useRealTimers();
    const actions = callbacks();
    const { container, rerender } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    const coverOpen =
      container.querySelector<HTMLElement>("[data-folder-open]");
    const angle = () =>
      Number(ROTATE_Y_DEG_RE.exec(coverOpen?.style.transform ?? "")?.[1] ?? 0);
    const widest = { value: 0 };
    const sample = () => {
      widest.value = Math.min(widest.value, angle());
    };

    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded />
      </Provider>
    );
    // Wide for a moment: past any hover the closed folder ever shows.
    await waitFor(() => {
      sample();
      expect(widest.value).toBeLessThan(-18);
    });
    // Then it falls back and rests just ajar while the papers lie out.
    await waitFor(() => expect(angle()).toBeCloseTo(-5, 0), { timeout: 3000 });

    // Past the post-toggle lock, a hover lifts the open cover further.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
    });
    fireEvent.pointerEnter(cover, { pointerType: "mouse" });
    await waitFor(() => expect(angle()).toBeCloseTo(-12, 0), {
      timeout: 3000,
    });
    fireEvent.pointerLeave(cover, { pointerType: "mouse" });
    await waitFor(() => expect(angle()).toBeCloseTo(-5, 0), { timeout: 3000 });

    // Closing lays it flat on the papers again.
    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    await waitFor(() => expect(angle()).toBeCloseTo(0, 0), { timeout: 3000 });
  });

  it("flings the cover open under the press, before the click lands", async () => {
    vi.useRealTimers();
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    const coverOpen =
      container.querySelector<HTMLElement>("[data-folder-open]");
    const angle = () =>
      Number(ROTATE_Y_DEG_RE.exec(coverOpen?.style.transform ?? "")?.[1] ?? 0);

    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    // Held, not yet released: wide open, and the folder has not toggled.
    await waitFor(() => expect(angle()).toBeLessThan(-18));
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();

    // Sliding off the cover lets go of it, closed.
    fireEvent.pointerLeave(cover, { pointerType: "mouse" });
    await waitFor(() => expect(angle()).toBeCloseTo(0, 0), { timeout: 3000 });
  });

  it("does not fling a folder that mounts open", async () => {
    vi.useRealTimers();
    const { container } = render(
      <Provider>
        <CardStack {...base} {...callbacks()} isExpanded />
      </Provider>
    );
    const coverOpen =
      container.querySelector<HTMLElement>("[data-folder-open]");
    const angles: number[] = [];
    await waitFor(
      () => {
        const value = Number(
          ROTATE_Y_DEG_RE.exec(coverOpen?.style.transform ?? "")?.[1] ?? 0
        );
        angles.push(value);
        expect(value).toBeCloseTo(-5, 0);
      },
      { timeout: 3000 }
    );
    expect(Math.min(...angles)).toBeGreaterThan(-10);
  });

  it("closes the hover peek while the folder is dragged", async () => {
    vi.useRealTimers();
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    const card0 = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="one"] > div'
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
    });
    fireEvent.pointerEnter(cover, { pointerType: "mouse" });
    await waitFor(() =>
      expect(card0?.style.transform).toContain("translateX(54px)")
    );
    fireEvent.mouseDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 40, clientY: 50 });
    await waitFor(() =>
      expect(card0?.style.transform).toContain("translateX(24px)")
    );
    // Re-entering mid-drag must not reopen it.
    fireEvent.pointerEnter(cover, { pointerType: "mouse" });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(card0?.style.transform).toContain("translateX(24px)");
    fireEvent.mouseUp(window);
  });
});

const writingStack: CanvasStackItem = {
  cover: {
    content: { count: 1000, label: "Writing" },
    id: "cover",
    kind: "folder-cover",
    size: { height: 340, width: 240 },
  },
  id: "writing",
  kind: "stack",
  pageSize: 6,
  position: { x: 0, y: 0 },
  stack: Array.from({ length: 1000 }, (_, index) => ({
    content: { slug: "ephemeral-design" },
    id: `article-${index}`,
    kind: "article",
    size: { height: 360, width: 240 },
  })),
  zIndex: 1,
};
const props = {
  dragDisabled: true,
  onBringToFront: vi.fn(),
  onPositionUpdate: vi.fn(),
  onToggleExpanded: vi.fn(),
  repulsionOffset: { x: 0, y: 0 },
  scale: 1,
  stack: writingStack,
};

describe("Writing folder rendering", () => {
  it("repels the cover and sibling cards without moving the document's shared-layout anchor", () => {
    const { container } = render(
      <CardStack
        {...props}
        cardRepulsionOffsets={
          new Map([
            ["cover", { x: -120, y: -20 }],
            ["article-0", { x: 0, y: 0 }],
            ["article-1", { x: 80, y: 10 }],
          ])
        }
        isExpanded
      />
    );
    const cover = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="cover"]'
    );
    const active = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="article-0"]'
    );
    const sibling = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="article-1"]'
    );
    expect(cover?.style.transform).toContain("translateX(-120px)");
    expect(cover?.style.transform).toContain("translateY(-20px)");
    expect(active?.style.transform).toBe("none");
    expect(sibling?.style.transform).toContain("translateX(80px)");
    expect(sibling?.style.transform).toContain("translateY(10px)");
    expect(Number(cover?.style.zIndex)).toBeGreaterThan(
      Number(sibling?.style.zIndex)
    );
  });
  it("stacks collapsed previews flat, slightly inside the folder, 8px apart", async () => {
    const { container } = render(<CardStack {...props} isExpanded={false} />);
    const cardAt = (index: number) =>
      container.querySelector<HTMLElement>(
        `[data-repulsion-card-id="article-${index}"] > div`
      );
    await waitFor(() => {
      expect(cardAt(0)?.style.transform).toContain("translateX(28px)");
      expect(cardAt(0)?.style.transform).toContain("scale(0.9)");
    });
    expect(cardAt(1)?.style.transform).toContain("translateX(36px)");
    expect(cardAt(0)?.style.transform).toContain("translateY(8px)");
    expect(cardAt(1)?.style.transform).toContain("translateY(8px)");
    expect(cardAt(0)?.style.transform).not.toContain("rotate(");
    expect(cardAt(1)?.style.transform).not.toContain("rotate(");
  });
  it("mounts only two inert previews while 1000 articles are collapsed", () => {
    const { container } = render(<CardStack {...props} isExpanded={false} />);
    const links = container.querySelectorAll('a[id^="article-"]');
    expect(links).toHaveLength(2);
    expect(container.querySelectorAll("[data-paper-content]")).toHaveLength(2);
    expect(
      Array.from(links).every(
        (link) =>
          link.getAttribute("tabindex") === "-1" && link.closest("[inert]")
      )
    ).toBe(true);
  });
  it("mounts only the active page and lets the pager select the next one", () => {
    const changePage = vi.fn();
    const { container, rerender } = render(
      <CardStack {...props} isExpanded onPageChange={changePage} />
    );
    expect(container.querySelectorAll('a[id^="article-"]')).toHaveLength(6);
    expect(container.querySelectorAll("[data-paper-content]")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Next articles" }));
    expect(changePage).toHaveBeenCalledWith(1);
    rerender(
      <CardStack {...props} isExpanded onPageChange={changePage} page={166} />
    );
    expect(container.querySelectorAll('a[id^="article-"]')).toHaveLength(4);
    expect(container.querySelectorAll("[data-paper-content]")).toHaveLength(4);
    expect(container.querySelector("#article-996")).not.toBeNull();
    expect(container.querySelector("#article-0")).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Next articles" })
        .hasAttribute("disabled")
    ).toBe(true);
  });
});

describe("Optical folder materials and caustics", () => {
  it("gives all 6 hero folders translucent optics, backlit caustics, z-20 labels, real FolderBack assemblies, and live card hooks", () => {
    const folderCases = [
      {
        cardSize: "350,350",
        caustic: "#2b3036",
        glass: false,
        label: "GitHub",
        name: "Toggle GitHub",
        stackItem: githubStack,
      },
      {
        cardSize: "350,350",
        caustic: "#877b68",
        glass: false,
        label: "Wealthsimple",
        name: "Toggle Wealthsimple",
        stackItem: wealthsimpleStack,
      },
      {
        cardSize: "350,350",
        caustic: "#2a6460",
        glass: true,
        label: "Mintlify",
        name: "Toggle Mintlify",
        stackItem: mintlifyStack,
      },
      {
        cardSize: "350,350",
        caustic: "#4a68a6",
        glass: false,
        label: "RBC",
        name: "Toggle RBC",
        stackItem: rbcStack,
      },
      {
        cardSize: "350,350",
        caustic: "#5eb693",
        glass: false,
        label: "Mosaic",
        name: "Toggle Mosaic",
        stackItem: mosaicStack,
      },
      {
        cardSize: "240,360",
        caustic: "#d9a344",
        glass: false,
        label: "Thoughts",
        name: "Toggle Thoughts folder",
        stackItem: realWritingStack,
      },
    ];

    for (const entry of folderCases) {
      const actions = callbacks();
      const { container } = render(
        <Provider>
          <CardStack
            {...base}
            {...actions}
            isExpanded={false}
            stack={entry.stackItem}
          />
        </Provider>
      );
      const cover = screen.getByRole("button", { name: entry.name });
      expect(cover.getAttribute("data-lamp-caustic")).toBe(entry.caustic);
      expect(cover.hasAttribute("data-lamp-glass")).toBe(entry.glass);
      expect(container.querySelector("canvas")).toBeNull();
      expect(screen.getByText(entry.label).closest(".z-20")).not.toBeNull();
      // FolderBack holds only the back sheet and divider tab: no fake papers.
      expect(container.querySelector("[data-folder-back]")).not.toBeNull();
      expect(container.querySelector("[data-folder-tab]")).not.toBeNull();
      expect(container.querySelector("[data-folder-sheet]")).toBeNull();
      // Live DOM card sync attributes on tucked cards.
      const card0 = container.querySelector<HTMLElement>(
        '[data-folder-card="0"]'
      );
      expect(card0?.dataset.folderCardSize).toBe(entry.cardSize);
      cleanup();
    }
  });

  it("preserves non-optics fallback behavior for folders without optics", () => {
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    expect(cover.getAttribute("data-lamp-caustic")).toBeNull();
    expect(cover.hasAttribute("data-lamp-glass")).toBe(false);
    expect(screen.getByText("Test Company").closest(".z-20")).toBeNull();
    expect(container.querySelector("[data-folder-tab]")).toBeNull();
    cleanup();

    if (stack.cover.kind !== "cover") {
      throw new Error("Expected cover");
    }
    const { container: coverContainer } = render(
      <FolderSurfaceReadyContext.Provider value={true}>
        <CoverCard content={stack.cover.content} />
      </FolderSurfaceReadyContext.Provider>
    );
    const coverSurface = coverContainer.querySelector<HTMLElement>(
      "[data-folder-css-surface]"
    );
    expect(coverSurface?.style.background).toBe(
      stack.cover.content.board.background
    );
    expect(coverSurface?.style.filter).toBe("");
    expect(coverContainer.querySelector("img")?.className).not.toContain(
      "opacity-0"
    );
  });

  it("suppresses transmissive CSS surfaces once WebGPU is ready and dims fallback boards at night", () => {
    const writingCover = realWritingStack.cover;
    if (writingCover.kind !== "folder-cover") {
      throw new Error("Expected folder-cover");
    }
    const { container } = render(
      <FolderSurfaceReadyContext.Provider value={true}>
        <FolderCoverCard content={writingCover.content} />
      </FolderSurfaceReadyContext.Provider>
    );
    const labelBox = screen.getByText("Thoughts").parentElement;
    expect(labelBox?.className).not.toContain("dark:ring-1");
    // Day paper blends to the Nocturne paper along the day/night slider.
    expect(labelBox?.className).toContain(
      "#fbf7ee,#ece4d4_var(--night-amount)"
    );
    const surface = container.querySelector<HTMLElement>(
      "[data-folder-css-surface]"
    );
    expect(surface?.style.background).toBe("transparent");
    expect(container.querySelector("img")?.className).toContain("opacity-0");
    cleanup();

    const { container: fallbackContainer } = render(
      <FolderSurfaceReadyContext.Provider value={false}>
        <FolderCoverCard content={writingCover.content} />
      </FolderSurfaceReadyContext.Provider>
    );
    const fallbackSurface = fallbackContainer.querySelector<HTMLElement>(
      "[data-folder-css-surface]"
    );
    expect(fallbackSurface?.style.background).toBe("#cc8638");
    expect(fallbackSurface?.style.filter).toBe(
      "brightness(calc(1 - 0.4 * var(--night, 0))) saturate(calc(1 - 0.5 * var(--night, 0)))"
    );
    cleanup();

    const mintlifyCover = mintlifyStack.cover;
    if (mintlifyCover.kind !== "cover") {
      throw new Error("Expected cover");
    }
    const { container: coverContainer } = render(
      <FolderSurfaceReadyContext.Provider value={true}>
        <CoverCard content={mintlifyCover.content} />
      </FolderSurfaceReadyContext.Provider>
    );
    const mintlifySurface = coverContainer.querySelector<HTMLElement>(
      "[data-folder-css-surface]"
    );
    expect(mintlifySurface?.style.background).toBe("transparent");
    expect(coverContainer.querySelector("img")?.className).toContain(
      "opacity-0"
    );
    expect(screen.getByText("Mintlify").closest(".z-20")).not.toBeNull();
    cleanup();

    const { container: fallbackCoverContainer } = render(
      <FolderSurfaceReadyContext.Provider value={false}>
        <CoverCard content={mintlifyCover.content} />
      </FolderSurfaceReadyContext.Provider>
    );
    expect(
      fallbackCoverContainer.querySelector<HTMLElement>(
        "[data-folder-css-surface]"
      )?.style.filter
    ).toBe(
      "brightness(calc(1 - 0.4 * var(--night, 0))) saturate(calc(1 - 0.5 * var(--night, 0)))"
    );
  });

  it("mounts FolderLighting overhanging the cover by its edge margin while keeping live DOM cards visible", () => {
    const store = createStore();
    store.set(deskLampAtom, true);
    const actions = callbacks();
    const { container } = render(
      <Provider store={store}>
        <CardStack
          {...base}
          {...actions}
          isExpanded={false}
          stack={mintlifyStack}
        />
      </Provider>
    );
    const coverBtn = screen.getByRole("button", { name: "Toggle Mintlify" });
    const canvas = coverBtn.querySelector<HTMLCanvasElement>(
      "canvas[data-folder-lighting]"
    );
    expect(canvas).not.toBeNull();
    // The shader draws the cover's edge inside this margin; see FOLDER_CANVAS_MARGIN.
    expect(canvas?.style.left).toBe(`-${FOLDER_CANVAS_MARGIN}px`);
    expect(canvas?.style.top).toBe(`-${FOLDER_CANVAS_MARGIN}px`);
    expect(canvas?.style.width).toBe(
      `calc(100% + ${FOLDER_CANVAS_MARGIN * 2}px)`
    );
    // Masked foreground wrapper sits at z-20 above the z-10 WebGPU canvas.
    const maskedSibling = canvas?.nextElementSibling as HTMLElement | null;
    expect(maskedSibling?.className).toContain("z-20");
    // Live DOM cards remain visible (never hidden with opacity: 0 on repulsion frames).
    const cards = container.querySelectorAll<HTMLElement>("[data-folder-card]");
    expect(cards).toHaveLength(2);
    expect(cards[0]?.parentElement?.style.opacity).toBe("");
    cleanup();
  });

  it("renders ProjectCard as an archival print whose title is a tab of its frame", () => {
    const { container, rerender } = render(
      <Provider>
        <ProjectCard
          content={{
            description: "Archival caption detail",
            image: "/project.webp",
            title: "Studio print",
          }}
          isExpanded
        />
      </Provider>
    );
    const sheet = container.querySelector<HTMLElement>("[data-lamp-shadow]");
    const frame = screen.getByRole("img", { name: "Studio print" })
      .parentElement as HTMLElement;
    expect(frame.className).toContain("rounded-[4px]");
    expect(frame?.className).not.toContain("rounded-4xl");
    const img = screen.getByRole("img", { name: "Studio print" });
    expect(img.className).toContain("brightness-[calc(1_-_0.14*var(--night))]");
    expect(img.className).toContain("rounded-xs");
    // The title is a tab of the print's own frame: same colour, square on
    // top where it joins the print, rounded below.
    const tab = screen.getByText("Studio print").parentElement;
    expect(tab?.className).toContain("bg-(--print-frame)");
    // One sheet: the print and its tab cast one shadow, and the tab is
    // there from the start rather than unrolling after the print lands.
    expect(sheet?.contains(frame)).toBe(true);
    expect(sheet?.contains(tab ?? null)).toBe(true);
    expect(tab?.style.clipPath ?? "").toBe("");
    expect(tab?.className).toContain("rounded-b-[4px]");
    expect(tab?.className).not.toContain("rounded-full");

    rerender(
      <Provider>
        <ProjectCard
          content={{
            image: "/project.webp",
            title: "Studio print",
          }}
          isExpanded={false}
        />
      </Provider>
    );
    const tuckedFrame = screen.getByRole("img", { name: "Studio print" })
      .parentElement as HTMLElement;
    expect(tuckedFrame.className).toContain("border-(--print-frame)");
  });
});
