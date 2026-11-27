import { describe, expect, it } from "vitest";
import { getSwagPosition, SWAG_LAYOUT } from "@/lib/card-layout";
import { DEFAULT_FAN_CONFIG } from "@/lib/fan";
import {
  computeHoverRipple,
  HOVER_RIPPLE_MAX_NEIGHBORS,
  HOVER_RIPPLE_MAX_PUSH_PX,
  MAX_OFFSET_PX,
  MAX_ROTATE_OFFSET_DEG,
  relaxSwagLayout,
} from "./swag-physics";

const COVER_WIDTH = 240;

describe("relaxSwagLayout", () => {
  it("handles empty and single-item collections cleanly", () => {
    expect(
      relaxSwagLayout({
        count: 0,
        coverWidth: COVER_WIDTH,
        fanConfig: DEFAULT_FAN_CONFIG,
      })
    ).toEqual([]);

    expect(
      relaxSwagLayout({
        count: 1,
        coverWidth: COVER_WIDTH,
        fanConfig: DEFAULT_FAN_CONFIG,
      })
    ).toEqual([{ dRotate: 0, dx: 0, dy: 0 }]);
  });

  it("produces deterministic organic offsets within displacement, rotation, and grid envelope bounds", () => {
    const count = 123;
    const first = relaxSwagLayout({
      count,
      coverWidth: COVER_WIDTH,
      fanConfig: DEFAULT_FAN_CONFIG,
      swagLayout: SWAG_LAYOUT,
    });
    const second = relaxSwagLayout({
      count,
      coverWidth: COVER_WIDTH,
      fanConfig: DEFAULT_FAN_CONFIG,
      swagLayout: SWAG_LAYOUT,
    });

    expect(first).toHaveLength(count);
    expect(first).toEqual(second);

    const anchors = Array.from({ length: count }, (_, index) =>
      getSwagPosition(index, COVER_WIDTH, DEFAULT_FAN_CONFIG, SWAG_LAYOUT)
    );
    const envMinX = Math.min(...anchors.map((a) => a.x));
    const envMaxX = Math.max(...anchors.map((a) => a.x));
    const envMinY = Math.min(...anchors.map((a) => a.y));
    const envMaxY = Math.max(...anchors.map((a) => a.y));

    let movedCount = 0;
    for (let index = 0; index < count; index += 1) {
      const anchor = anchors[index];
      const offset = first[index];
      const dist = Math.hypot(offset.dx, offset.dy);

      expect(dist).toBeLessThanOrEqual(MAX_OFFSET_PX + 1e-6);
      expect(dist).toBeLessThanOrEqual(18);
      expect(Math.abs(offset.dRotate)).toBeLessThanOrEqual(
        MAX_ROTATE_OFFSET_DEG + 1e-6
      );

      const relaxedX = anchor.x + offset.dx;
      const relaxedY = anchor.y + offset.dy;
      expect(relaxedX).toBeGreaterThanOrEqual(envMinX - 1e-6);
      expect(relaxedX).toBeLessThanOrEqual(envMaxX + 1e-6);
      expect(relaxedY).toBeGreaterThanOrEqual(envMinY - 1e-6);
      expect(relaxedY).toBeLessThanOrEqual(envMaxY + 1e-6);

      // Never pushes any sticker past the cover's right margin.
      expect(relaxedX).toBeGreaterThanOrEqual(
        COVER_WIDTH + DEFAULT_FAN_CONFIG.expandGapPx - 1e-6
      );

      if (dist > 0.5) {
        movedCount += 1;
      }
    }

    // Relaxation actually moves stickers out of rigid mechanical alignment.
    expect(movedCount).toBeGreaterThan(count * 0.7);
  });
});

describe("computeHoverRipple", () => {
  const desktopPositions = Array.from({ length: 30 }, (_, index) => {
    const pos = getSwagPosition(
      index,
      COVER_WIDTH,
      DEFAULT_FAN_CONFIG,
      SWAG_LAYOUT
    );
    return { x: pos.x, y: pos.y };
  });

  it("returns an empty map when nothing is hovered or index is out of range", () => {
    expect(computeHoverRipple(desktopPositions, null).size).toBe(0);
    expect(computeHoverRipple(desktopPositions, -1).size).toBe(0);
    expect(computeHoverRipple(desktopPositions, 999).size).toBe(0);
  });

  it("nudges the 4-6 nearest neighbors radially outward without moving the hovered item", () => {
    // Interior item (row 2, col 2) has full surrounding neighbors.
    const hoveredIndex = 2 * SWAG_LAYOUT.columns + 2;
    const ripple = computeHoverRipple(desktopPositions, hoveredIndex);

    expect(ripple.has(hoveredIndex)).toBe(false);
    expect(ripple.size).toBeGreaterThanOrEqual(4);
    expect(ripple.size).toBeLessThanOrEqual(HOVER_RIPPLE_MAX_NEIGHBORS);

    const origin = desktopPositions[hoveredIndex];
    for (const [neighborIndex, offset] of ripple) {
      const neighbor = desktopPositions[neighborIndex];
      const push = Math.hypot(offset.dx, offset.dy);

      expect(push).toBeGreaterThan(0);
      expect(push).toBeLessThanOrEqual(HOVER_RIPPLE_MAX_PUSH_PX + 1e-6);

      // Radial direction must point away from the hovered sticker.
      const dot =
        (neighbor.x - origin.x) * offset.dx +
        (neighbor.y - origin.y) * offset.dy;
      expect(dot).toBeGreaterThan(0);
    }
  });

  it("handles corner items and non-positive options cleanly", () => {
    const cornerRipple = computeHoverRipple(desktopPositions, 0);
    expect(cornerRipple.has(0)).toBe(false);
    expect(cornerRipple.size).toBeGreaterThanOrEqual(2);
    expect(cornerRipple.size).toBeLessThanOrEqual(HOVER_RIPPLE_MAX_NEIGHBORS);

    expect(
      computeHoverRipple(desktopPositions, 0, { maxNeighbors: 0 }).size
    ).toBe(0);
    expect(computeHoverRipple(desktopPositions, 0, { maxPushPx: 0 }).size).toBe(
      0
    );
  });
});
