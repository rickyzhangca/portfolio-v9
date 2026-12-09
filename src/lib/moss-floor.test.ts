import { describe, expect, it } from "vitest";
import {
  getMossCamera,
  getMossFloorScale,
  getMossStationScrollStep,
  getVisibleMossTiles,
  hitTestMossScreen,
  type MossFloorManifest,
  toStationLocal,
  viewportToWorld,
} from "./moss-floor";

const FLOOR: MossFloorManifest = {
  encoding: { maxRatio: 14, maxSky: 1.4 },
  stations: [0, 1, 2].map((index) => ({
    bodyHalf: [400, 300] as const,
    mask: null,
    rotationDeg: index === 1 ? 90 : 0,
    screenHalf: [360, 270] as const,
    x: index === 1 ? 1000 : 900,
    y: 800 + index * 1000,
  })),
  sun: {
    color: [1, 0.9, 0.8],
    elevationDeg: 56,
    screenDir: [-0.7, -0.7],
    skyColor: [0.6, 0.7, 0.9],
  },
  texelsPerPx: 1.5,
  tile: { height: 1200, texHeight: 1800, texWidth: 2700 },
  tiles: [0, 1, 2].map((index) => ({
    file: `floor-${index}.webp`,
    height: 1200,
    y: index * 1200,
  })),
  world: { firstY: 800, height: 3600, pitch: 1000, width: 1800 },
};

describe("moss floor geometry", () => {
  it("fits the iPad on wide and narrow screens and fills the width", () => {
    expect(getMossFloorScale(1500, 900, FLOOR)).toBeCloseTo(1);
    expect(getMossFloorScale(3000, 1760, FLOOR)).toBeCloseTo(2);
    // Narrow screens zoom to the iPad plus a little moss.
    expect(getMossFloorScale(430, 900, FLOOR)).toBeCloseTo(430 / 860);
    // Never narrower than the strip.
    expect(getMossFloorScale(3600, 400, FLOOR)).toBeCloseTo(2);
  });

  it("scrolls one station per pitch at the floor's scale", () => {
    expect(getMossStationScrollStep(1500, 900, FLOOR)).toBe(1000);
    expect(getMossStationScrollStep(430, 900, FLOOR)).toBe(500);
  });

  it("anchors the active iPad and clamps the camera to the strip", () => {
    const camera = getMossCamera(1, 430, 900, FLOOR);
    expect(camera.scale).toBeCloseTo(0.5);
    // Station 1 sits at the narrow anchor (0.5, 0.38) of the viewport.
    expect(camera.centerX).toBeCloseTo(1000);
    expect(camera.centerY - (0.5 - 0.38) * 1800).toBeCloseTo(1800);
    // A wide viewport shows most of the strip, so x stays inside it.
    const wide = getMossCamera(1, 1500, 900, FLOOR);
    expect(wide.centerX).toBeLessThanOrEqual(1800 - 750);
    const first = getMossCamera(-3, 1500, 900, FLOOR);
    expect(first.centerY).toBeGreaterThanOrEqual(450);
    const last = getMossCamera(9, 1500, 900, FLOOR);
    expect(last.centerY).toBeLessThanOrEqual(3600 - 450);
  });

  it("eases sideways between stations", () => {
    const halfway = getMossCamera(0.5, 430, 900, FLOOR);
    const start = getMossCamera(0, 430, 900, FLOOR);
    const end = getMossCamera(1, 430, 900, FLOOR);
    expect(halfway.centerX).toBeCloseTo((start.centerX + end.centerX) / 2);
    const early = getMossCamera(0.1, 430, 900, FLOOR);
    // Smoothstep: barely moved after a tenth of the way.
    expect(early.centerX - start.centerX).toBeLessThan(
      (end.centerX - start.centerX) * 0.1
    );
  });

  it("maps viewport points to world points", () => {
    const camera = { centerX: 900, centerY: 800, scale: 2 };
    expect(viewportToWorld(500, 300, camera, 1000, 600)).toEqual({
      x: 900,
      y: 800,
    });
    expect(viewportToWorld(700, 400, camera, 1000, 600)).toEqual({
      x: 1000,
      y: 850,
    });
  });

  it("hit-tests rotated screens in screen-local coordinates", () => {
    const top = hitTestMossScreen(900 - 360, 800 - 270, FLOOR);
    expect(top).toEqual({ stationIndex: 0, u: 0, v: 0 });
    expect(hitTestMossScreen(900, 800 + 280, FLOOR)).toBeNull();
    // Station 1 is turned a quarter: its local +x points down the page.
    const local = toStationLocal(FLOOR.stations[1], 1000, 1800 + 100);
    expect(local.x).toBeCloseTo(100);
    expect(local.y).toBeCloseTo(0);
    const hit = hitTestMossScreen(1000, 1800 + 360, FLOOR);
    expect(hit?.stationIndex).toBe(1);
    expect(hit?.u).toBeCloseTo(1);
    expect(hit?.v).toBeCloseTo(0.5);
  });

  it("lists the tiles a camera needs, nearest first", () => {
    const camera = { centerX: 900, centerY: 1250, scale: 1 };
    expect(getVisibleMossTiles(camera, 900, 0, FLOOR)).toEqual([1, 0]);
    expect(getVisibleMossTiles(camera, 900, 1200, FLOOR)).toEqual([1, 0, 2]);
  });
});
