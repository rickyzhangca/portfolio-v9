import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAMP_CONFIG,
  getNocturneHorizonAnchor,
  NOCTURNE_HORIZON_RADIUS_SCALE,
  NOCTURNE_STRIP_HALF_LENGTH_SCALE,
} from "./lamp-config";

describe("lamp-config", () => {
  it("uses the V2 grazing Nocturne defaults for elevation and strip half-length", () => {
    expect(DEFAULT_LAMP_CONFIG.nocturneElevationPx).toBe(66);
    expect(NOCTURNE_STRIP_HALF_LENGTH_SCALE).toBe(0.48);
  });

  it("places the default Nocturne horizon anchor along the bottom-left edge", () => {
    const anchor = getNocturneHorizonAnchor(
      DEFAULT_LAMP_CONFIG.nocturneAngleDeg,
      1440,
      900
    );
    // 122° in screen azimuth (+x right, +y down) sits bottom-left of center.
    expect(anchor.x).toBeLessThan(720);
    expect(anchor.y).toBeGreaterThan(900);
  });

  it("maps cardinal screen azimuths to right, bottom, left, and top edges", () => {
    const width = 1000;
    const height = 800;
    const radius = width * NOCTURNE_HORIZON_RADIUS_SCALE;

    const right = getNocturneHorizonAnchor(0, width, height);
    expect(right.x).toBeCloseTo(500 + radius);
    expect(right.y).toBeCloseTo(400);

    const bottom = getNocturneHorizonAnchor(90, width, height);
    expect(bottom.x).toBeCloseTo(500);
    expect(bottom.y).toBeCloseTo(400 + radius);

    const left = getNocturneHorizonAnchor(180, width, height);
    expect(left.x).toBeCloseTo(500 - radius);
    expect(left.y).toBeCloseTo(400);

    const top = getNocturneHorizonAnchor(270, width, height);
    expect(top.x).toBeCloseTo(500);
    expect(top.y).toBeCloseTo(400 - radius);
  });
});
