import { describe, expect, it } from "vitest";
import { travelKeyframes } from "./translation-animator";

describe("TranslationAnimator", () => {
  it("slides a word along its line when it stays on it", () => {
    const frames = travelKeyframes(
      { height: 25, left: 300, top: 100 },
      { height: 25, left: 100, top: 101 }
    );
    expect(frames).toHaveLength(2);
    expect(frames[0]?.transform).toBe("translate(200px, -1px)");
    expect(frames.some((frame) => frame.opacity !== undefined)).toBe(false);
  });

  it("sends a word down the page off the line's end and in from the start", () => {
    const frames = travelKeyframes(
      { height: 25, left: 600, top: 100 },
      { height: 25, left: 40, top: 125 }
    );
    expect(frames.map((frame) => frame.transform)).toEqual([
      "translate(560px, -25px)",
      // Exits rightward along its old line...
      "translate(580px, -25px)",
      // ...and arrives from the left on its new one, never moving diagonally
      // while it can be seen.
      "translate(-20px, 0)",
      "translate(0, 0)",
    ]);
    expect(frames.map((frame) => frame.opacity)).toEqual([1, 0, 0, 1]);
  });

  it("sends a word up the page backwards", () => {
    const frames = travelKeyframes(
      { height: 25, left: 40, top: 125 },
      { height: 25, left: 600, top: 100 }
    );
    expect(frames[1]?.transform).toBe("translate(-580px, 25px)");
    expect(frames[2]?.transform).toBe("translate(20px, 0)");
  });
});
