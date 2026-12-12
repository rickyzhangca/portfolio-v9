import { describe, expect, it } from "vitest";
import {
  bucketFor,
  getFrameTransformCache,
  isTicking,
  type LampListener,
  runListeners,
} from "./desk-lamp-listeners";

describe("lamp listener phases", () => {
  it("reprojects only early and late reads, then writes, with a fresh shared cache", () => {
    const calls: string[] = [];
    const initialCache = getFrameTransformCache();
    const register = (phase: "early" | "late" | "normal") => {
      const bucket = bucketFor(phase);
      const listener: LampListener = (_lamp, _time, elapsed) => {
        expect(elapsed).toBe(0);
        expect(isTicking()).toBe(true);
        expect(getFrameTransformCache()).not.toBe(initialCache);
        calls.push(`read ${phase}`);
        return () => {
          expect(isTicking()).toBe(true);
          calls.push(`write ${phase}`);
        };
      };
      bucket.add(listener);
      return () => bucket.delete(listener);
    };
    const cleanup = [register("late"), register("normal"), register("early")];
    try {
      runListeners({ x: 0, y: 0 }, 10, 0, true);
      expect(calls).toEqual([
        "read early",
        "read late",
        "write early",
        "write late",
      ]);
      expect(isTicking()).toBe(false);
    } finally {
      for (const stop of cleanup) {
        stop();
      }
    }
  });
});
