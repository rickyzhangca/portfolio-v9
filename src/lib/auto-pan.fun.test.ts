import { describe, expect, it } from "vitest";
import { getFunStackAutoPanTarget } from "./auto-pan";
import { createMockFunStack } from "./auto-pan-test-helpers";

describe("getFunStackAutoPanTarget", () => {
  it("returns null when expanded fun stack content fits within viewport", () => {
    const funStack = createMockFunStack("f1", 100, 100, 1, 240, 360, 2);

    const result = getFunStackAutoPanTarget(
      funStack,
      { scale: 1, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).toBeNull();
  });

  it("centers horizontally but uses margin vertically when content is too tall to center", () => {
    // 8 items => estimated list height 1072px (taller than 1080 - 2*margin).
    const funStack = createMockFunStack("f2", 1800, 800, 1, 240, 360, 8);

    const result = getFunStackAutoPanTarget(
      funStack,
      { scale: 1, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).not.toBeNull();
    // Width fits, so X uses centering; height doesn't fit, so Y uses margin.
    // contentCenterX = groupX + (0 + 944) / 2 = 1800 + 472 = 2272
    expect(result?.x).toBe(1920 / 2 - 2272);
    expect(result?.y).toBe(40 - 800);
  });

  it("uses margin transform when zoomed in enough that content can't be centered", () => {
    const funStack = createMockFunStack("f3", 0, 0, 1, 240, 360, 1);

    const result = getFunStackAutoPanTarget(
      funStack,
      { scale: 4, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).not.toBeNull();
    expect(result?.x).toBe(40);
    expect(result?.y).toBe(40);
  });

  it("uses top-left margin when content is too wide to center, even if height could be centered", () => {
    const funStack = createMockFunStack("f4", 0, 400, 1, 240, 360, 1);

    const result = getFunStackAutoPanTarget(
      funStack,
      { scale: 1, positionX: 0, positionY: 0 },
      800,
      1080
    );

    expect(result).not.toBeNull();
    // Not enough horizontal space -> pin to top-left margin (both axes).
    expect(result?.x).toBe(40);
    expect(result?.y).toBe(40 - 400);
  });
});
