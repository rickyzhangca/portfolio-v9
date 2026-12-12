import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoverCard } from "@/cards/cover/cover-card";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import {
  githubStack,
  mintlifyStack,
  mosaicStack,
  rbcStack,
  wealthsimpleStack,
} from "@/scenes/data/companies";
import { writingStack as realWritingStack } from "@/scenes/data/writing";
import { CardStack } from "./card-group";
import { base, callbacks, stack } from "./card-group-test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Optical folder materials and caustics", () => {
  it("gives all 6 hero folders translucent optics, backlit caustics, z-20 labels, real FolderBack assemblies, and live card hooks", () => {
    const folderCases = [
      {
        cardSize: "350,350",
        caustic: "#303030",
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
});
