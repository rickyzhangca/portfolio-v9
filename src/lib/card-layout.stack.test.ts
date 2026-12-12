import { getAutoPanTarget } from "@/lib/auto-pan";
import { createMockCover, createMockStack } from "@/test-utils/test-helpers";
import { describe, expect, it } from "vitest";
import {
  getExpandedStackLayout,
  getStackPage,
  getWritingCollapsedPose,
} from "./card-layout";
import { DEFAULT_FAN_CONFIG } from "./fan";
import { createMockCard } from "./card-layout-test-helpers";

describe("writing collapsed stack", () => {
  const cover = { height: 340, width: 240 };
  const card = { height: 360, width: 240 };

  it("tucks flat cards inside the folder, 8px apart and on one height", () => {
    const front = getWritingCollapsedPose(0, cover, card, 8);
    const back = getWritingCollapsedPose(1, cover, card, 8);
    expect(front.rotate).toBe(0);
    expect(back.rotate).toBe(0);
    expect(front.scale).toBe(back.scale);
    expect(front.scale * card.height).toBeLessThan(cover.height);
    expect(front.scale * card.width).toBeLessThan(cover.width);
    expect(front.y).toBe(back.y);
    expect(back.x - front.x).toBe(8);
    expect(front.x + front.scale * card.width).toBe(cover.width + 4);
  });

  it("opens the same stack a little further on hover", () => {
    const resting = getWritingCollapsedPose(1, cover, card, 8);
    const hovered = getWritingCollapsedPose(1, cover, card, 12);
    expect(hovered.y).toBe(resting.y);
    expect(hovered.scale).toBe(resting.scale);
    expect(hovered.x - resting.x).toBe(8);
    expect(
      getWritingCollapsedPose(1, cover, card, 12).x -
        getWritingCollapsedPose(0, cover, card, 12).x
    ).toBe(12);
  });
});

describe("bounded stack pages", () => {
  it("includes the actual left edge when a card rotates around its top-left corner", () => {
    const config = {
      ...DEFAULT_FAN_CONFIG,
      arcStepPx: 0,
      expandGapPx: 0,
      rotateStepDeg: 45,
    };
    const layout = getExpandedStackLayout(
      undefined,
      [createMockCard("rotated", 100, 200)],
      config
    );
    expect(layout.bounds.minX).toBeCloseTo(-200 * Math.sin(Math.PI / 4));
    expect(layout.bounds.maxX).toBeCloseTo(100 * Math.cos(Math.PI / 4));
    expect(layout.bounds.maxY).toBeCloseTo(300 * Math.sin(Math.PI / 4));
  });
  it.each([3, 100, 1000])(
    "limits layout work for %s cards to the current page",
    (count) => {
      const cards = Array.from({ length: count }, (_, index) =>
        createMockCard(`p${index}`, 240, 360)
      );
      const stack = {
        ...createMockStack(
          "writing",
          0,
          0,
          1,
          createMockCover("cover", 240, 340),
          cards
        ),
        pageSize: 6,
      };
      const page = getStackPage(stack, 0);
      expect(page.cards).toHaveLength(Math.min(count, 6));
      expect(page.pageCount).toBe(Math.ceil(count / 6));
      const layout = getExpandedStackLayout(
        stack.cover,
        page.cards,
        DEFAULT_FAN_CONFIG
      );
      expect(layout.placements).toHaveLength(Math.min(count, 6));
      const smallStack = { ...stack, stack: cards.slice(0, 6) };
      expect(
        getAutoPanTarget(
          stack,
          DEFAULT_FAN_CONFIG,
          { positionX: 0, positionY: 0, scale: 1 },
          800,
          600
        )
      ).toEqual(
        getAutoPanTarget(
          smallStack,
          DEFAULT_FAN_CONFIG,
          { positionX: 0, positionY: 0, scale: 1 },
          800,
          600
        )
      );
    }
  );
  it("clamps invalid pages and exposes the final partial page", () => {
    const stack = {
      ...createMockStack(
        "writing",
        0,
        0,
        1,
        createMockCover("cover"),
        Array.from({ length: 14 }, (_, index) => createMockCard(`p${index}`))
      ),
      pageSize: 6,
    };
    expect(getStackPage(stack, 999).cards.map(({ id }) => id)).toEqual([
      "p12",
      "p13",
    ]);
    expect(getStackPage(stack, -1).page).toBe(0);
    expect(getStackPage(stack, Number.NaN).page).toBe(0);
    expect(getStackPage({ ...stack, stack: [] }).pageCount).toBe(1);
  });
});
