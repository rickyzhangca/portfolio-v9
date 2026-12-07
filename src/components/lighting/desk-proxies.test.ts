import { describe, expect, it } from "vitest";
import {
  type DeskProxy,
  followDeskProxiesCamera,
  getDeskProxies,
  MAX_RECEIVER_PROXIES,
  PROXY_FLOATS,
  packReceiverProxies,
  parseCausticColor,
  queryReceiverProxies,
  RECEIVER_PROXIES_FLOATS,
  setDeskProxies,
} from "./desk-proxies";

const makeRect = (
  left: number,
  top: number,
  width: number,
  height: number
): DOMRect =>
  ({
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
  }) as DOMRect;

const makeProxy = (overrides: Partial<DeskProxy> = {}): DeskProxy => ({
  bottomZ: 28,
  cosA: 1,
  cx: 150,
  cy: 150,
  depth: 1,
  element: document.createElement("div"),
  extraLift: 16,
  halfH: 60,
  halfW: 80,
  itemRoot: document.createElement("div"),
  opacity: 1,
  planeOwned: true,
  radius: 12,
  shape: "box",
  sinA: 0,
  topZ: 30,
  zIndex: 10,
  ...overrides,
});

describe("desk-proxies", () => {
  it("transforms elevated overlapping casters into receiver local coordinates and skips lower-z or same-item casters", () => {
    const receiverItem = document.createElement("div");
    receiverItem.className = "canvas-entrance-item";
    const receiverWrapper = document.createElement("div");
    receiverWrapper.style.zIndex = "5";
    const receiver = document.createElement("div");
    receiverWrapper.appendChild(receiver);
    receiverItem.appendChild(receiverWrapper);

    // Receiver at (100, 100), 200x100 local px, scaled 2x -> screen rect (100..500, 100..300), center (300, 200).
    const receiverRect = makeRect(100, 100, 400, 200);
    const linear = { a: 2, b: 0, c: 0, d: 2 };

    const elevated = makeProxy({
      bottomZ: 56,
      cx: 340,
      cy: 220,
      halfH: 40,
      halfW: 60,
      topZ: 60,
      zIndex: 10,
    });
    const lowerZ = makeProxy({
      bottomZ: 56,
      cx: 340,
      cy: 220,
      topZ: 60,
      zIndex: 2,
    });
    const sameItem = makeProxy({
      bottomZ: 56,
      cx: 340,
      cy: 220,
      itemRoot: receiverItem,
      topZ: 60,
      zIndex: 10,
    });
    const farAway = makeProxy({
      bottomZ: 56,
      cx: 2000,
      cy: 2000,
      topZ: 60,
      zIndex: 10,
    });

    const result = queryReceiverProxies(
      receiver,
      10,
      200,
      100,
      linear,
      receiverRect,
      2,
      { x: 200, y: 100 },
      240,
      [lowerZ, sameItem, farAway, elevated]
    );

    expect(result.proxies).toHaveLength(1);
    const [hit] = result.proxies;
    expect(hit).toBeDefined();
    // Delta (+40, +20) in screen px / 2x scale = (+20, +10) from local center (100, 50).
    expect(hit?.cx).toBeCloseTo(120, 4);
    expect(hit?.cy).toBeCloseTo(60, 4);
    expect(hit?.halfW).toBeCloseTo(30, 4);
    expect(hit?.halfH).toBeCloseTo(20, 4);
    expect(hit?.bottomZ).toBeCloseTo(28, 4);
    expect(hit?.topZ).toBeCloseTo(30, 4);
    expect(result.key.length).toBeGreaterThan(0);
  });

  it("caps results to MAX_RECEIVER_PROXIES and packs unused slots as zero", () => {
    const receiver = document.createElement("div");
    const rect = makeRect(0, 0, 400, 400);
    const linear = { a: 1, b: 0, c: 0, d: 1 };
    const proxies = Array.from({ length: 6 }, (_, i) =>
      makeProxy({
        cx: 200 + i * 2,
        cy: 200,
        depth: 1 + i * 0.2,
        glass: i === 5,
        shape: i === 5 ? "folder" : "box",
      })
    );

    const result = queryReceiverProxies(
      receiver,
      4,
      400,
      400,
      linear,
      rect,
      1,
      { x: 100, y: 100 },
      240,
      proxies
    );

    expect(result.proxies).toHaveLength(MAX_RECEIVER_PROXIES);
    // Highest score (folder with depth 2.0) sorts first.
    expect(result.proxies[0]?.shapeCode).toBe(1);

    const buffer = new Float32Array(4 + RECEIVER_PROXIES_FLOATS);
    packReceiverProxies(result.proxies.slice(0, 1), buffer, 4, 10, 20);
    expect(buffer[4]).toBeCloseTo((result.proxies[0]?.cx ?? 0) + 10, 4);
    expect(buffer[5]).toBeCloseTo((result.proxies[0]?.cy ?? 0) + 20, 4);
    // Slot 1..3 must be zeroed so shader skips them.
    for (let slot = 1; slot < MAX_RECEIVER_PROXIES; slot += 1) {
      const offset = 4 + slot * PROXY_FLOATS;
      expect(buffer[offset + 7]).toBe(0);
    }
  });

  it("parses hex strings and RGB tuples for backlit caustic tints", () => {
    const emerald = parseCausticColor("#10b981");
    expect(emerald?.[0]).toBeCloseTo(16 / 255, 4);
    expect(emerald?.[1]).toBeCloseTo(185 / 255, 4);
    expect(emerald?.[2]).toBeCloseTo(129 / 255, 4);

    const shortHex = parseCausticColor("#f80");
    expect(shortHex?.[0]).toBeCloseTo(1, 4);
    expect(shortHex?.[1]).toBeCloseTo(136 / 255, 4);
    expect(shortHex?.[2]).toBeCloseTo(0, 4);

    expect(parseCausticColor([1.5, -0.2, 0.5])).toEqual([1, 0, 0.5]);
    expect(parseCausticColor("not-a-color")).toBeNull();
    expect(parseCausticColor(null)).toBeNull();
  });

  it("carries held proxies with the camera when it pans or zooms", () => {
    const proxy = makeProxy({ cx: 150, cy: 150 });
    setDeskProxies([proxy], { left: 100, scale: 1, top: 50 });
    expect(getDeskProxies()[0]).toBe(proxy);

    // Panned 40px right and 200px up: the shadow moves with the card.
    followDeskProxiesCamera({ left: 140, scale: 1, top: -150 });
    expect(getDeskProxies()[0]).toMatchObject({ cx: 190, cy: -50, halfW: 80 });

    // Zoomed 2x about the camera origin: sizes and heights scale too.
    followDeskProxiesCamera({ left: 100, scale: 2, top: 50 });
    expect(getDeskProxies()[0]).toMatchObject({
      bottomZ: 56,
      cx: 200,
      cy: 250,
      halfH: 120,
      halfW: 160,
      radius: 24,
      topZ: 60,
    });

    // A fresh measurement replaces the followed copy.
    setDeskProxies([proxy], { left: 0, scale: 1, top: 0 });
    expect(getDeskProxies()[0]).toBe(proxy);
    setDeskProxies([]);
  });
});
