import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoverCard } from "@/cards/cover/cover-card";
import { FolderCoverCard } from "@/cards/folder-cover/folder-cover-card";
import { ProjectCard } from "@/cards/project/project-card";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import { deskLampAtom } from "@/context/atoms";
import { FOLDER_CANVAS_MARGIN } from "@/lib/folder-shape";
import { mintlifyStack } from "@/scenes/data/companies";
import { writingStack as realWritingStack } from "@/scenes/data/writing";
import { CardStack } from "./card-group";
import { base, callbacks } from "./card-group-test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Optical folder materials and caustics", () => {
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
