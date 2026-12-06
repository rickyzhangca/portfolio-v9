import { describe, expect, it } from "vitest";
import { getSwagPosition, SWAG_LAYOUT } from "./card-layout";
import { DEFAULT_FAN_CONFIG } from "./fan";
import { getSwagFlight } from "./swag-flight";
import { BAG_HEIGHT, BAG_WIDTH } from "./swag-bag";

const OPTIONS = { imageHeight: SWAG_LAYOUT.imageHeight, liftScale: 0.55 };

const inside = { rotate: 3, scale: 0.5, x: 60, y: 38 };

const placedAt = (index: number) => {
  const position = getSwagPosition(
    index,
    BAG_WIDTH,
    DEFAULT_FAN_CONFIG,
    SWAG_LAYOUT
  );
  return {
    rotate: position.rotate,
    scale: SWAG_LAYOUT.expandedScale,
    x: position.x,
    y: position.y,
  };
};

describe("swag flight", () => {
  it("starts inside the bag and lands in place", () => {
    const placed = placedAt(7);
    const flight = getSwagFlight(inside, placed, "out", OPTIONS);
    expect(flight.x[0]).toBeCloseTo(inside.x);
    expect(flight.y[0]).toBeCloseTo(inside.y);
    expect(flight.x.at(-1)).toBeCloseTo(placed.x);
    expect(flight.y.at(-1)).toBeCloseTo(placed.y);
    expect(flight.scale.at(-1)).toBeCloseTo(placed.scale);
    expect(flight.times.at(-1)).toBe(1);
  });

  it("rises straight out of the zip before it turns", () => {
    const flight = getSwagFlight(inside, placedAt(3), "out", OPTIONS);
    const rise = (flight.y[0] ?? 0) - (flight.y[1] ?? 0);
    const drift = Math.abs((flight.x[1] ?? 0) - (flight.x[0] ?? 0));
    expect(rise).toBeGreaterThan(drift * 2);
  });

  it("never crosses the bag's face once out", () => {
    for (let index = 0; index < SWAG_LAYOUT.columns * 7; index += 1) {
      const flight = getSwagFlight(inside, placedAt(index), "out", OPTIONS);
      flight.times.forEach((time, sample) => {
        if (time < flight.clearFrom) {
          return;
        }
        const x = flight.x[sample] ?? 0;
        const y = flight.y[sample] ?? 0;
        const height = OPTIONS.imageHeight * (flight.scale[sample] ?? 1);
        const overBag = x < BAG_WIDTH && y + height > 0 && y < BAG_HEIGHT;
        expect(overBag, `sticker ${index} at ${time}`).toBe(false);
      });
    }
  });

  it("flies back in along the same path", () => {
    const placed = placedAt(9);
    const out = getSwagFlight(inside, placed, "out", OPTIONS);
    const back = getSwagFlight(inside, placed, "in", OPTIONS);
    expect(back.x[0]).toBeCloseTo(placed.x);
    expect(back.y.at(-1)).toBeCloseTo(inside.y);
    // Clear of the bag until it drops back into the zip near the end.
    expect(back.clearUntil).toBeGreaterThan(0.7);
    expect(out.clearFrom).toBeLessThan(0.3);
  });
});
