import { describe, expect, it } from "vitest";
import {
  glyphWidth,
  placeGraphemes,
  planScramble,
  type ScrambleRun,
  scrambleGlyph,
  scrambleRuns,
  splitGraphemes,
} from "./text-scramble";

const LATIN = /^[a-z]$/u;
const HAN = /^\p{Script=Han}$/u;
const fixed = () => 0.5;
const join = (runs: ScrambleRun[]) => runs.map((run) => run.text).join("");
const width = (text: string) =>
  splitGraphemes(text).reduce(
    (sum, character) => sum + glyphWidth(character),
    0
  );

/** A left-to-right wave: share 0 turns at 0ms, share 1 at 100ms. */
const sweep = {
  delayAt: (share: number) => share * 100,
  jitter: 0,
  random: fixed,
  scramble: 50,
};

describe("scrambleGlyph", () => {
  it("draws noise from the script of the character it turns into", () => {
    expect(scrambleGlyph("w", fixed)).toMatch(LATIN);
    expect(scrambleGlyph("设", fixed)).toMatch(HAN);
    expect(scrambleGlyph("，", fixed)).toMatch(HAN);
  });

  it("keeps spaces, so English keeps its word breaks", () => {
    expect(scrambleGlyph(" ", fixed)).toBe(" ");
  });
});

describe("placeGraphemes", () => {
  it("spaces characters by visual width, Chinese twice as wide", () => {
    const [latin, han] = placeGraphemes(["a", "设"]);
    expect(latin).toBeCloseTo(0.55 / 1.55 / 2);
    expect(han).toBeCloseTo((0.55 + 0.5) / 1.55);
  });
});

describe("scrambleRuns", () => {
  const plan = planScramble("Figma got heavy", "Figma 变重了", sweep);

  it("starts on the old text and ends on the new one", () => {
    expect(join(scrambleRuns(plan, -1, fixed))).toBe("Figma got heavy");
    expect(join(scrambleRuns(plan, plan.duration, fixed))).toBe("Figma 变重了");
    expect(scrambleRuns(plan, plan.duration, fixed)).toHaveLength(1);
  });

  it("marks the characters still scrambling as unsettled", () => {
    const runs = scrambleRuns(plan, 60, fixed);
    expect(runs.some((run) => !run.settled)).toBe(true);
    expect(runs[0]).toEqual({ settled: true, text: "F" });
  });

  it("moves the width steadily from one text to the other", () => {
    const long = planScramble(
      "Designers are now expected to think like software architects",
      "设计师被要求像软件架构师一样思考",
      sweep
    );
    let previous = Number.POSITIVE_INFINITY;
    for (let elapsed = 0; elapsed <= long.duration; elapsed += 5) {
      const current = width(join(scrambleRuns(long, elapsed, fixed)));
      // Never wider than where it started, never back up by more than a glyph.
      expect(current).toBeLessThanOrEqual(previous + 1);
      previous = current;
    }
  });

  it("follows the wave, not the text order", () => {
    // Right to left: the end of the line turns first.
    const backwards = planScramble("abcd", "wxyz", {
      ...sweep,
      delayAt: (share) => (1 - share) * 100,
    });
    const runs = scrambleRuns(backwards, 100, fixed);
    expect(runs[0]?.settled).toBe(false);
    expect(runs.at(-1)).toEqual({ settled: true, text: "yz" });
  });
});
