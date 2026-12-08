import { describe, expect, it, vi } from "vitest";
import { getInsertedSlidePose, getViewerLayout } from "@/lib/slide-layout";
import { SV1_SIZE } from "@/lib/sv1";
import { type DirectorCallbacks, Sv1Director } from "./sv1-director";

const createDirector = () => {
  const calls = {
    card: [] as (number | null)[],
    power: [] as [boolean, string][],
    seated: [] as (number | null)[],
  };
  const callbacks: DirectorCallbacks = {
    setAttached: vi.fn(),
    setCard: (index) => calls.card.push(index),
    setPower: (on, fade) => calls.power.push([on, fade]),
    setRaised: vi.fn(),
    setScreen: vi.fn(),
    setSeated: (index) => calls.seated.push(index),
  };
  const layout = getViewerLayout(1440, 900);
  // Reduced motion: every move takes a few milliseconds.
  const director = new Sv1Director(4, layout, callbacks, true);
  director.start();
  director.placeOnDesk({ origin: { x: 100, y: 100 }, scale: 1 });
  return { callbacks, calls, director, layout };
};

const settled = (director: Sv1Director, index: number | null) =>
  vi.waitFor(
    () => {
      expect(director.seatedIndex).toBe(index);
    },
    { timeout: 3000 }
  );

describe("Sv1Director", () => {
  it("lifts SV-1, seats the pressed slide and describes it", async () => {
    const { calls, director, layout } = createDirector();
    await director.open(2);
    await settled(director, 2);
    expect(calls.power.at(-1)).toEqual([true, "fast"]);
    expect(calls.card.at(-1)).toBe(2);
    expect(director.insert.get()).toBeCloseTo(1);
    expect(director.slides[2]?.x.get()).toBeCloseTo(
      getInsertedSlidePose(layout).x
    );
    expect(director.device.scale.get()).toBeCloseTo(layout.device.scale);
    director.stop();
  });

  it("swaps slides, putting the last one back in its envelope", async () => {
    const { callbacks, calls, director } = createDirector();
    await director.open(0);
    await settled(director, 0);
    director.step(1);
    await settled(director, 1);
    await vi.waitFor(() =>
      expect(callbacks.setAttached).toHaveBeenLastCalledWith(0, true)
    );
    expect(calls.card.at(-1)).toBe(1);
    // Steps stop at either end.
    director.step(-1);
    await settled(director, 0);
    director.step(-1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(director.seatedIndex).toBe(0);
    director.stop();
  });

  it("ejects into standby, and wakes for the next slide", async () => {
    const { calls, director } = createDirector();
    await director.open(1);
    await settled(director, 1);
    director.request(null);
    await vi.waitFor(() => expect(calls.power.at(-1)).toEqual([false, "slow"]));
    expect(director.seatedIndex).toBeNull();
    expect(calls.card.at(-1)).toBeNull();
    director.request(3);
    await settled(director, 3);
    expect(calls.power.at(-1)).toEqual([true, "fast"]);
    director.stop();
  });

  it("puts everything away and lays SV-1 back on the desk", async () => {
    const { calls, director } = createDirector();
    await director.open(1);
    await settled(director, 1);
    await director.close(() => ({ origin: { x: 40, y: 60 }, scale: 0.5 }));
    expect(calls.power.at(-1)).toEqual([false, "fast"]);
    expect(director.device.x.get()).toBeCloseTo(
      40 + (SV1_SIZE.width / 2) * 0.5
    );
    expect(director.device.y.get()).toBeCloseTo(
      60 + (SV1_SIZE.height / 2) * 0.5
    );
    expect(director.lift.get()).toBeCloseTo(0);
    // Requests after closing are ignored.
    director.request(2);
    expect(director.seatedIndex).toBeNull();
  });
});
