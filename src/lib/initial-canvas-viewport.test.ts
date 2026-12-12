import { describe, expect, it } from "vitest";
import { initialItems } from "@/scenes/home-scene";
import { createMockStack } from "@/test-utils/test-helpers";
import type { CanvasItem } from "@/types/canvas";
import {
  getInitialCanvasViewport,
  getSceneBounds,
} from "./initial-canvas-viewport";

describe("getInitialCanvasViewport", () => {
  it("centers the full desktop scene with equal horizontal and vertical padding when it fits", () => {
    const bounds = getSceneBounds(initialItems);
    expect(bounds).not.toBeNull();
    const viewport = getInitialCanvasViewport(initialItems, 3000, 2200, false);
    expect(viewport.positionX + (bounds?.left ?? 0)).toBeCloseTo(
      (3000 - ((bounds?.right ?? 0) - (bounds?.left ?? 0))) / 2
    );
    expect(viewport.positionY + (bounds?.top ?? 0)).toBeCloseTo(
      (2200 - ((bounds?.bottom ?? 0) - (bounds?.top ?? 0))) / 2
    );
  });

  it("keeps the existing top-left camera position when the scene does not fit", () => {
    expect(getInitialCanvasViewport(initialItems, 1440, 1000, false)).toEqual({
      positionX: 0,
      positionY: 0,
      scale: 1,
    });
  });

  it("lowers a tall scene on a wide screen in step with its side margins", () => {
    const bounds = getSceneBounds(initialItems);
    const width = (bounds?.right ?? 0) - (bounds?.left ?? 0);
    const top = bounds?.top ?? 0;
    const narrowGap = getInitialCanvasViewport(
      initialItems,
      width + 400,
      600,
      false
    );
    expect(narrowGap.positionY + top).toBeCloseTo(Math.max(top, 80));

    const wideGap = getInitialCanvasViewport(
      initialItems,
      width + 2000,
      600,
      false
    );
    expect(wideGap.positionX + (bounds?.left ?? 0)).toBeCloseTo(1000);
    expect(wideGap.positionY + top).toBe(144);
  });

  it("aligns scene edges when the viewport exactly matches its bounds", () => {
    const bounds = getSceneBounds(initialItems);
    expect(bounds).not.toBeNull();
    const viewport = getInitialCanvasViewport(
      initialItems,
      (bounds?.right ?? 0) - (bounds?.left ?? 0),
      (bounds?.bottom ?? 0) - (bounds?.top ?? 0),
      false
    );
    expect(viewport.positionX).toBe(-(bounds?.left ?? 0));
    expect(viewport.positionY).toBe(-(bounds?.top ?? 0));
  });

  it("does not reposition a compact scene", () => {
    const compactItems: CanvasItem[] = [createMockStack("compact", 24, 32)];
    expect(getInitialCanvasViewport(compactItems, 390, 844, true)).toEqual({
      positionX: 0,
      positionY: 0,
      scale: 1,
    });
  });
});
