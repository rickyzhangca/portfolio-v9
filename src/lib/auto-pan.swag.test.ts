import { describe, expect, it } from "vitest";
import { DEFAULT_FAN_CONFIG } from "@/lib/fan";
import { createMockSwagStack } from "@/test-utils/test-helpers";
import {
  getFunStackAutoPanTarget,
  getSwagStackAutoPanTarget,
} from "./auto-pan";
import { createMockFunStack } from "./auto-pan-test-helpers";

describe("swag auto-pan uses rendered fan geometry", () => {
  it("centers the exact occupied columns, without a trailing gap", () => {
    const stack = createMockSwagStack("swag", 1800, 100);
    stack.swags = [{ src: "/swag.webp", label: "Swag" }];
    const fanConfig = {
      rotateStepDeg: 0,
      arcStepPx: 0,
      expandGapPx: 50,
      expandRowGapPx: 10,
    };
    const target = getSwagStackAutoPanTarget(
      stack,
      { scale: 1, positionX: 0, positionY: 0 },
      1000,
      800,
      fanConfig
    );
    // 100px cover + 50px gap + 166px image at 1.05x, 111px image height at 1.05x.
    expect(target?.x).toBeCloseTo(500 - (1800 + 324.3 / 2));
    expect(target?.y).toBeCloseTo(400 - (100 + 116.55 / 2));
    expect(target?.scale).toBe(1);
  });

  it("includes cover height even when there are no swag images", () => {
    const stack = createMockSwagStack("swag", 1800, 100);
    const target = getSwagStackAutoPanTarget(
      stack,
      { scale: 1, positionX: 0, positionY: 0 },
      1000,
      800
    );
    expect(target).toEqual({ x: -1350, y: 250, scale: 1 });
  });

  it("recomputes bounds after fan configuration changes and covers multiple rows", () => {
    const stack = createMockSwagStack("swag", 900, 700);
    stack.swags = Array.from({ length: 7 }, (_, i) => ({
      src: `/${i}.webp`,
      label: `${i}`,
    }));
    const viewport = { scale: 1, positionX: 0, positionY: 0 };
    const compact = getSwagStackAutoPanTarget(
      stack,
      viewport,
      2000,
      1500,
      DEFAULT_FAN_CONFIG
    );
    const wide = getSwagStackAutoPanTarget(stack, viewport, 2000, 1500, {
      ...DEFAULT_FAN_CONFIG,
      expandGapPx: 200,
      arcStepPx: 10,
    });
    expect(wide).not.toEqual(compact);
    expect(wide?.x).toBe(40 - stack.position.x);
  });
});
describe("measured fun stack bounds", () => {
  it("uses actual content height instead of centering an underestimated list", () => {
    const item = createMockFunStack("fun", 1800, 500, 1, 240, 360, 2);
    const viewport = { scale: 1, positionX: 0, positionY: 0 };
    const estimate = getFunStackAutoPanTarget(item, viewport, 1440, 1000);
    const measured = getFunStackAutoPanTarget(item, viewport, 1440, 1000, 1600);
    expect(estimate?.y).toBe(-180);
    expect(measured).toEqual({
      x: 720 - (1800 + 944 / 2),
      y: 40 - 500,
      scale: 1,
    });
  });

  it("centers measured content on both axes when it fits at the current scale", () => {
    const item = createMockFunStack("fun", 1800, 500, 1, 240, 360, 2);
    expect(
      getFunStackAutoPanTarget(
        item,
        { scale: 0.5, positionX: 0, positionY: 0 },
        1000,
        800,
        600
      )
    ).toEqual({
      x: 500 - (1800 + 944 / 2) * 0.5,
      y: 400 - (500 + 600 / 2) * 0.5,
      scale: 0.5,
    });
  });

  it("does not reserve a nonexistent detail column for empty stacks", () => {
    const item = createMockFunStack("fun", 100, 100, 1, 240, 360, 0);
    expect(
      getFunStackAutoPanTarget(
        item,
        { scale: 1, positionX: 0, positionY: 0 },
        600,
        600,
        0
      )
    ).toBeNull();
  });
});
