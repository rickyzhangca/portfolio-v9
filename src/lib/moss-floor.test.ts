import { describe, expect, it } from "vitest";
import {
  clampMossCamera,
  DEFAULT_MOSS_FLOOR_V3,
  getBaseMossScale,
  getDefaultMossCamera,
  getMinMossZoom,
  getMossCameraScale,
  hitTestMossIpadScreen,
  MOSS_MAX_ZOOM,
  MOSS_NARROW_ANCHOR,
  MOSS_WIDE_ANCHOR,
  type MossFloorV3Manifest,
  normalizeMossFloorManifest,
  panMossCameraByScreenDelta,
  toIpadLocal,
  viewportToWorld,
  worldToViewport,
  zoomMossCameraAtPoint,
} from "./moss-floor";

const FLOOR: MossFloorV3Manifest = {
  encoding: { maxShade: 1.25, maxSun: 4.8 },
  ipad: {
    bodyHalf: [350.75, 271.12],
    glassCornerPx: 40.5,
    glassHalf: [347.5, 267.9],
    mask: {
      file: "ipad-mask.webp",
      rect: [690, 490, 1430, 1070],
    },
    rotationDeg: -2.2,
    screenCornerPx: 16,
    screenHalf: [326.25, 246.62],
    x: 1060,
    y: 780,
  },
  metersPerPx: 0.0004,
  sun: {
    azimuthDeg: 135,
    color: [1, 0.93, 0.8],
    elevationDeg: 52,
    screenDir: [-Math.SQRT1_2, -Math.SQRT1_2],
    solarAngleDeg: 0.53,
  },
  texelsPerPx: 2.4,
  textures: {
    preview: "moss-preview.webp",
    shade: "moss-shade.webp",
    sun: "moss-sun.webp",
    texHeight: 3840,
    texWidth: 5760,
  },
  version: 3,
  world: { height: 1600, width: 2400 },
};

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
    const panned = panMossCameraByScreenDelta(start, 100, -60, vw, vh, FLOOR);
    expect(panned.centerX).toBeCloseTo(start.centerX - 100);
    expect(panned.centerY).toBeCloseTo(start.centerY + 60);

    const clamped = panMossCameraByScreenDelta(
      start,
      50_000,
      50_000,
      vw,
      vh,
      FLOOR
    );
    expect(clamped.centerX).toBeCloseTo(vw / 2);
    expect(clamped.centerY).toBeCloseTo(vh / 2);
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
