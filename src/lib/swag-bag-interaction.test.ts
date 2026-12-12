import { describe, expect, it } from "vitest";
import {
  BAG_POCKET,
  BAG_WIDTH,
  type BagSimulation,
  type BagSticker,
  confineSticker,
  createBagSimulation,
  FILM_CELL,
  FILM_COLS,
  getBagMouthPose,
} from "./swag-bag";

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

describe("swag bag interaction", () => {
  it("holds no stickers when no picture is allowed in the window", () => {
    const simulation = createBagSimulation([]);
    expect(simulation.stickers).toHaveLength(0);
    expect(simulation.fill).toBeGreaterThan(2);
  });

  it("dents the film under a pressing fingertip and puffs the rest", () => {
    const simulation = createBagSimulation(ASPECTS);
    settle(simulation);
    const x = 90;
    const y = 130;
    const far = { x: 40, y: 200 };
    const before = filmAt(simulation, x, y);
    const farBefore = filmAt(simulation, far.x, far.y);
    simulation.setFinger(x, y, 1);
    run(simulation, 0.6);
    expect(filmAt(simulation, x, y)).toBeLessThan(before);
    expect(filmAt(simulation, far.x, far.y)).toBeGreaterThan(farBefore);
    simulation.setFinger(x, y, 0);
    settle(simulation);
    expect(filmAt(simulation, x, y)).toBeCloseTo(before, 1);
  });

  it("holds the pile through gentle moves and slides it on a fling", () => {
    const simulation = createBagSimulation(ASPECTS);
    const [, , sticker] = simulation.stickers;
    if (!sticker) {
      throw new Error("no stickers");
    }
    simulation.setAcceleration(400, 0);
    simulation.step(1 / 60);
    expect(sticker.vx).toBe(0);
    for (let frame = 0; frame < 6; frame += 1) {
      simulation.setAcceleration(6000, 0);
      simulation.step(1 / 60);
    }
    // The bag lurches right; the stickers lag behind it, to the left.
    expect(sticker.x).toBeLessThan(sticker.home.x);
    for (const each of simulation.stickers) {
      expect(cornersInside(each)).toBe(true);
    }
  });

  it("pushes a sticker that pokes through a seal back inside", () => {
    const sticker: BagSticker = {
      angle: 0.3,
      delay: 0,
      halfHeight: 28,
      halfWidth: 30,
      home: { angle: 0, x: 90, y: 120 },
      image: 0,
      phase: "in",
      va: 0,
      vx: -50,
      vy: 0,
      x: BAG_POCKET.left + 10,
      y: 120,
    };
    for (let pass = 0; pass < 30; pass += 1) {
      confineSticker(sticker);
    }
    expect(cornersInside(sticker)).toBe(true);
    expect(sticker.vx).toBeGreaterThanOrEqual(0);
  });

  it("spreads loose stickers along the middle of the mouth", () => {
    const poses = Array.from({ length: 100 }, (_, index) =>
      getBagMouthPose(index)
    );
    const xs = new Set(poses.map((pose) => Math.round(pose.x)));
    expect(xs.size).toBeGreaterThan(20);
    for (const pose of poses) {
      expect(Math.abs(pose.x - BAG_WIDTH / 2)).toBeLessThanOrEqual(28);
      expect(Math.abs(pose.angle)).toBeLessThanOrEqual(9);
    }
  });

  it("steps quickly enough to run every frame", () => {
    const simulation = createBagSimulation(ASPECTS);
    simulation.setFinger(90, 120, 1);
    const start = performance.now();
    run(simulation, 1);
    const perFrame = (performance.now() - start) / 60;
    expect(perFrame).toBeLessThan(4);
  });
});
