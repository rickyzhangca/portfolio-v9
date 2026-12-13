import { describe, expect, it } from "vitest";
import {
  getDefaultMossCamera,
  getMossCameraScale,
  hitTestMossIpadScreen,
  type MossFloorV3Manifest,
  panMossCameraByScreenDelta,
  toIpadLocal,
  viewportToWorld,
  zoomMossCameraAtPoint,
} from "./moss-floor";
import { FLOOR } from "./moss-floor-test-helpers";

describe("moss floor v3 geometry & camera", () => {
  it("pins the exact world point under the cursor during focal-point zoom", () => {
    const vw = 1440;
    const vh = 900;
    const start = getDefaultMossCamera(vw, vh, FLOOR);
    const cursorX = 980;
    const cursorY = 310;

    const beforeWorld = viewportToWorld(cursorX, cursorY, start, vw, vh, FLOOR);
    const zoomed = zoomMossCameraAtPoint(
      start,
      1.35,
      cursorX,
      cursorY,
      vw,
      vh,
      FLOOR
    );
    expect(zoomed.zoom).toBeCloseTo(1.35);
    const afterWorld = viewportToWorld(cursorX, cursorY, zoomed, vw, vh, FLOOR);
    expect(afterWorld.x).toBeCloseTo(beforeWorld.x, 4);
    expect(afterWorld.y).toBeCloseTo(beforeWorld.y, 4);

    // Zooming out near an edge still clamps strictly inside [0, 2400] x [0, 1600].
    const edgeOut = zoomMossCameraAtPoint(
      { centerX: 2200, centerY: 1450, zoom: 2 },
      0.5,
      vw,
      vh,
      vw,
      vh,
      FLOOR
    );
    const edgeScale = getMossCameraScale(edgeOut, vw, vh, FLOOR);
    expect(edgeOut.centerX + vw / (2 * edgeScale)).toBeLessThanOrEqual(
      FLOOR.world.width + 1e-6
    );
    expect(edgeOut.centerY + vh / (2 * edgeScale)).toBeLessThanOrEqual(
      FLOOR.world.height + 1e-6
    );
  });

  it("pans 1:1 with pointer screen deltas and stops cleanly at world edges", () => {
    const vw = 1440;
    const vh = 860;
    const start = getDefaultMossCamera(vw, vh, FLOOR);
    const scale = getMossCameraScale(start, vw, vh, FLOOR);
    const panned = panMossCameraByScreenDelta(start, 100, -60, vw, vh, FLOOR);
    expect(panned.centerX).toBeCloseTo(start.centerX - 100 / scale);
    expect(panned.centerY).toBeCloseTo(start.centerY + 60 / scale);

    const clamped = panMossCameraByScreenDelta(
      start,
      50_000,
      50_000,
      vw,
      vh,
      FLOOR
    );
    expect(clamped.centerX).toBeCloseTo(vw / (2 * scale));
    expect(clamped.centerY).toBeCloseTo(vh / (2 * scale));
  });

  it("hit-tests the rotated iPad Pro screen including its rounded corners", () => {
    // Centre of the iPad maps to (0.5, 0.5).
    const centerHit = hitTestMossIpadScreen(FLOOR.ipad.x, FLOOR.ipad.y, FLOOR);
    expect(centerHit).not.toBeNull();
    expect(centerHit?.u).toBeCloseTo(0.5, 4);
    expect(centerHit?.v).toBeCloseTo(0.5, 4);

    // Outside screenHalf misses.
    expect(
      hitTestMossIpadScreen(FLOOR.ipad.x, FLOOR.ipad.y + 260, FLOOR)
    ).toBeNull();

    // Test 90-degree rotation local frame & rounded corner rejection.
    const rotated: MossFloorV3Manifest = {
      ...FLOOR,
      ipad: {
        ...FLOOR.ipad,
        rotationDeg: 90,
        screenCornerPx: 20,
        screenHalf: [300, 200],
        x: 1000,
        y: 800,
      },
    };
    const local = toIpadLocal(rotated.ipad, 1000, 800 + 150);
    expect(local.x).toBeCloseTo(150);
    expect(local.y).toBeCloseTo(0);

    // Right edge of rotated screen (local x = 300, y = 0 -> world (1000, 1100)).
    const edgeHit = hitTestMossIpadScreen(1000, 1100, rotated);
    expect(edgeHit?.u).toBeCloseTo(1, 4);
    expect(edgeHit?.v).toBeCloseTo(0.5, 4);

    // Sharp bounding-box corner (local x = 299, y = 199) is outside the 20px rounded corner.
    expect(hitTestMossIpadScreen(1000 - 199, 800 + 299, rotated)).toBeNull();
  });
});
