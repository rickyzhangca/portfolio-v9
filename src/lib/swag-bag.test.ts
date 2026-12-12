import { describe, expect, it } from "vitest";
import {
  BAG_PEEK_OPEN,
  BAG_POCKET,
  BAG_SIDE_SEAL,
  BAG_WIDTH,
  BAG_WINDOW,
  BAG_ZIP_SPLIT,
  type BagSimulation,
  type BagSticker,
  createBagSimulation,
  FILM_CELL,
  FILM_COLS,
  getBagPileSlots,
  getVisibleBagStickers,
} from "./swag-bag";

/** Twenty-nine pictures, as many as the text-free whitelist holds. */
const ASPECTS = Array.from({ length: 29 }, (_, index) =>
  index % 2 === 0 ? 0.8 : 1.2
);

const filmAt = (simulation: BagSimulation, x: number, y: number) =>
  simulation.film[
    Math.floor(y / FILM_CELL) * FILM_COLS + Math.floor(x / FILM_CELL)
  ] ?? 0;

const run = (simulation: BagSimulation, seconds: number) => {
  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) {
    simulation.step(1 / 60);
  }
};

const settle = (simulation: BagSimulation) => {
  for (let frame = 0; frame < 2000 && simulation.isActive(); frame += 1) {
    simulation.step(1 / 60);
  }
};

const cornersInside = (sticker: BagSticker) => {
  const cos = Math.cos(sticker.angle);
  const sin = Math.sin(sticker.angle);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].every(([sx = 0, sy = 0]) => {
    const lx = sx * sticker.halfWidth;
    const ly = sy * sticker.halfHeight;
    const x = sticker.x + lx * cos - ly * sin;
    const y = sticker.y + lx * sin + ly * cos;
    return (
      x >= BAG_POCKET.left - 0.5 &&
      x <= BAG_POCKET.right + 0.5 &&
      y >= BAG_POCKET.top - 0.5 &&
      y <= BAG_POCKET.bottom + 0.5
    );
  });
};

describe("swag bag simulation", () => {
  it("packs each picture once inside the pocket and puffs the film into a pillow", () => {
    const simulation = createBagSimulation(ASPECTS);
    expect(simulation.stickers).toHaveLength(ASPECTS.length);
    for (const sticker of simulation.stickers) {
      expect(cornersInside(sticker)).toBe(true);
    }
    // No picture repeats.
    expect(new Set(simulation.stickers.map((s) => s.image)).size).toBe(
      ASPECTS.length
    );
    // Welded flat along the seals and above the zip, a soft pillow in the
    // middle: sealed air holds the film off the thin pile, so the stickers'
    // edges do not print through it.
    expect(filmAt(simulation, 2, 120)).toBe(0);
    expect(filmAt(simulation, 90, 4)).toBe(0);
    const middle = filmAt(simulation, 90, 130);
    expect(middle).toBeGreaterThan(8);
    const nearby = [-6, -3, 3, 6].map((dx) => filmAt(simulation, 90 + dx, 130));
    for (const height of nearby) {
      expect(Math.abs(height - middle)).toBeLessThan(0.8);
    }
    expect(middle).toBeGreaterThan(filmAt(simulation, 24, 130));
    expect(filmAt(simulation, 24, 130)).toBeGreaterThan(
      filmAt(simulation, BAG_SIDE_SEAL + 2, 130)
    );
  });

  it("covers the window with the top layer of the pile", () => {
    const top = getBagPileSlots(ASPECTS.length).slice(-12);
    for (const slot of top) {
      expect(slot.x).toBeGreaterThan(BAG_WINDOW.x);
      expect(slot.x).toBeLessThan(BAG_WINDOW.x + BAG_WINDOW.width);
      expect(slot.y).toBeGreaterThan(BAG_WINDOW.y);
      expect(slot.y).toBeLessThan(BAG_WINDOW.y + BAG_WINDOW.height);
    }
  });

  it("parts the zip while peeking and shuts it again", () => {
    const simulation = createBagSimulation(ASPECTS);
    simulation.setPeek(true);
    run(simulation, 1);
    // Unzipped end to end, but parted only a little.
    expect(simulation.zipOpen).toBeGreaterThan(BAG_PEEK_OPEN * 0.7);
    expect(simulation.zipOpen).toBeLessThan(BAG_PEEK_OPEN * 1.3);
    expect(simulation.zipProfile[0]).toBeGreaterThan(0);
    simulation.setPeek(false);
    settle(simulation);
    expect(simulation.zipOpen).toBe(0);
  });

  it("draws the whole pile up toward the zip, the top layers out of it", () => {
    const simulation = createBagSimulation(ASPECTS);
    const rest = simulation.stickers.map((sticker) => sticker.y);
    const riseOf = () =>
      simulation.stickers.map(
        (sticker, index) => (rest[index] ?? 0) - sticker.y
      );
    const last = ASPECTS.length - 1;
    simulation.setPeek(true);
    run(simulation, 0.12);
    // The upper layers set off first.
    const early = riseOf();
    expect(early[last]).toBeGreaterThan((early[0] ?? 0) * 2);
    run(simulation, 1.5);
    const rise = riseOf();
    // Every sticker rises and stays packed in the pile.
    for (const [index, sticker] of simulation.stickers.entries()) {
      expect(sticker.phase).toBe("in");
      expect(rise[index]).toBeGreaterThan(2);
    }
    // The bottom layers barely; the topmost comes out of the zip, and only
    // the top few do.
    const outOfZip = simulation.stickers.filter(
      (sticker) => sticker.y - sticker.halfHeight < BAG_ZIP_SPLIT
    );
    expect(outOfZip.length).toBeGreaterThan(1);
    expect(outOfZip.length).toBeLessThan(ASPECTS.length / 3);
    const top = simulation.stickers[last];
    expect((top?.y ?? 0) - (top?.halfHeight ?? 0)).toBeLessThan(
      BAG_ZIP_SPLIT - (top?.halfHeight ?? 0) * 0.6
    );
    expect(Math.max(...rise.slice(0, Math.floor(last * 0.4)))).toBeLessThan(6);
    // Within the zip's width.
    for (const sticker of outOfZip) {
      expect(sticker.x - sticker.halfWidth).toBeGreaterThan(BAG_SIDE_SEAL - 2);
      expect(sticker.x + sticker.halfWidth).toBeLessThan(
        BAG_WIDTH - BAG_SIDE_SEAL + 2
      );
    }
    simulation.setPeek(false);
    settle(simulation);
    for (const [index, sticker] of simulation.stickers.entries()) {
      expect(Math.abs(sticker.y - (rest[index] ?? 0))).toBeLessThan(1);
    }
  });

  it("settles and reports that it can sleep", () => {
    const simulation = createBagSimulation(ASPECTS);
    settle(simulation);
    expect(simulation.isActive()).toBe(false);
  });

  it("pours the stickers out of the zip and drops them back home", () => {
    const simulation = createBagSimulation(ASPECTS);
    const packedFill = simulation.fill;
    simulation.setOpen(true);
    run(simulation, 1);
    expect(simulation.stickers.every((s) => s.phase === "out")).toBe(true);
    expect(getVisibleBagStickers(simulation.stickers)).toHaveLength(0);
    expect(simulation.zipOpen).toBeGreaterThan(0.85);
    expect(simulation.fill).toBeLessThan(packedFill);

    simulation.setOpen(false);
    settle(simulation);
    for (const sticker of simulation.stickers) {
      expect(sticker.phase).toBe("in");
      expect(
        Math.hypot(sticker.x - sticker.home.x, sticker.y - sticker.home.y)
      ).toBeLessThan(1);
    }
    expect(simulation.zipOpen).toBe(0);
    expect(simulation.isActive()).toBe(false);
  });

  it("opens and closes at once when asked to skip the motion", () => {
    const simulation = createBagSimulation(ASPECTS);
    simulation.setOpen(true, { immediate: true });
    expect(getVisibleBagStickers(simulation.stickers)).toHaveLength(0);
    simulation.setOpen(false, { immediate: true });
    expect(getVisibleBagStickers(simulation.stickers)).toHaveLength(
      ASPECTS.length
    );
  });
});
