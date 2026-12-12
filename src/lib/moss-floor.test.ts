import { describe, expect, it } from "vitest";
import {
  clampMossCamera,
  DEFAULT_MOSS_FLOOR_V3,
  getBaseMossScale,
  getDefaultMossCamera,
  getMinMossZoom,
  getMossCameraScale,
  MOSS_MAX_ZOOM,
  MOSS_NARROW_ANCHOR,
  MOSS_WIDE_ANCHOR,
  normalizeMossFloorManifest,
  worldToViewport,
} from "./moss-floor";
import { FLOOR } from "./moss-floor-test-helpers";

describe("moss floor v3 geometry & camera", () => {
  it("normalizes v3 manifests and falls back cleanly on v2 or invalid data", () => {
    expect(normalizeMossFloorManifest({ version: 2 })).toEqual(
      DEFAULT_MOSS_FLOOR_V3
    );
    expect(normalizeMossFloorManifest(null)).toEqual(DEFAULT_MOSS_FLOOR_V3);
    const custom = normalizeMossFloorManifest({
      ...FLOOR,
      ipad: { ...FLOOR.ipad, x: 1120, y: 810 },
      world: { height: 1700, width: 2500 },
    });
    expect(custom.version).toBe(3);
    expect(custom.world).toEqual({ height: 1700, width: 2500 });
    expect(custom.ipad.x).toBe(1120);
    expect(custom.ipad.y).toBe(810);
  });

  it("frames the desktop and narrow resting scales while never exposing out-of-bounds borders", () => {
    const desktopScale = getBaseMossScale(1440, 860, FLOOR);
    expect(desktopScale).toBeCloseTo(1);
    // iPad glass width (~695 world px) occupies ~48% of the 1440px viewport beside the right-side text column.
    expect((FLOOR.ipad.glassHalf[0] * 2 * desktopScale) / 1440).toBeCloseTo(
      0.48,
      2
    );

    // At minimum zoom across diverse aspect ratios, viewport always stays inside 2400 x 1600.
    const viewports: readonly [number, number][] = [
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
      [3440, 1440],
      [430, 932],
      [375, 667],
    ];
    for (const [vw, vh] of viewports) {
      const minZoom = getMinMossZoom(vw, vh, FLOOR);
      const minScale = minZoom * getBaseMossScale(vw, vh, FLOOR);
      expect(vw / minScale).toBeLessThanOrEqual(FLOOR.world.width + 1e-6);
      expect(vh / minScale).toBeLessThanOrEqual(FLOOR.world.height + 1e-6);
    }
  });

  it("places the iPad at the desktop and narrow resting anchors", () => {
    const desktop = getDefaultMossCamera(1480, 920, FLOOR);
    expect(desktop.zoom).toBe(1);
    const desktopIpad = worldToViewport(
      FLOOR.ipad.x,
      FLOOR.ipad.y,
      desktop,
      1480,
      920,
      FLOOR
    );
    expect(desktopIpad.x / 1480).toBeCloseTo(MOSS_WIDE_ANCHOR.x, 3);
    expect(desktopIpad.y / 920).toBeCloseTo(MOSS_WIDE_ANCHOR.y, 3);

    const tablet = getDefaultMossCamera(768, 900, FLOOR);
    expect(tablet.zoom).toBe(1);
    const tabletIpad = worldToViewport(
      FLOOR.ipad.x,
      FLOOR.ipad.y,
      tablet,
      768,
      900,
      FLOOR
    );
    expect(tabletIpad.x / 768).toBeCloseTo(MOSS_NARROW_ANCHOR.x, 3);
    expect(tabletIpad.y / 900).toBeCloseTo(MOSS_NARROW_ANCHOR.y, 3);

    // On tall portrait phones, vertical clamping prevents out-of-bounds margins while staying centered on X.
    const phone = getDefaultMossCamera(430, 900, FLOOR);
    const phoneScale = getMossCameraScale(phone, 430, 900, FLOOR);
    expect(phone.centerY - 900 / (2 * phoneScale)).toBeGreaterThanOrEqual(
      -1e-6
    );
    expect(phone.centerY + 900 / (2 * phoneScale)).toBeLessThanOrEqual(
      FLOOR.world.height + 1e-6
    );
    const phoneIpad = worldToViewport(
      FLOOR.ipad.x,
      FLOOR.ipad.y,
      phone,
      430,
      900,
      FLOOR
    );
    expect(phoneIpad.x / 430).toBeCloseTo(MOSS_NARROW_ANCHOR.x, 3);
  });

  it("clamps zoom and camera bounds strictly inside the 2400 x 1600 world", () => {
    const vw = 1440;
    const vh = 900;
    const minZoom = getMinMossZoom(vw, vh, FLOOR);

    const tooFarOut = clampMossCamera(
      { centerX: -500, centerY: -300, zoom: 0.1 },
      vw,
      vh,
      FLOOR
    );
    expect(tooFarOut.zoom).toBeCloseTo(minZoom);
    const minScale = getMossCameraScale(tooFarOut, vw, vh, FLOOR);
    expect(tooFarOut.centerX - vw / (2 * minScale)).toBeGreaterThanOrEqual(
      -1e-6
    );
    expect(tooFarOut.centerY - vh / (2 * minScale)).toBeGreaterThanOrEqual(
      -1e-6
    );

    const tooFarIn = clampMossCamera(
      { centerX: 9999, centerY: 9999, zoom: 9 },
      vw,
      vh,
      FLOOR
    );
    expect(tooFarIn.zoom).toBe(MOSS_MAX_ZOOM);
    const maxScale = getMossCameraScale(tooFarIn, vw, vh, FLOOR);
    expect(tooFarIn.centerX + vw / (2 * maxScale)).toBeLessThanOrEqual(
      FLOOR.world.width + 1e-6
    );
    expect(tooFarIn.centerY + vh / (2 * maxScale)).toBeLessThanOrEqual(
      FLOOR.world.height + 1e-6
    );
  });
});
