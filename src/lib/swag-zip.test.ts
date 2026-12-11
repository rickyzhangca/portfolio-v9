import { describe, expect, it } from "vitest";
import {
  createZip,
  ZIP_OPEN_PULL,
  ZIP_PEEK_PULL,
  ZIP_SEGMENTS,
  type Zip,
} from "./swag-zip";

const run = (zip: Zip, seconds: number, onFrame?: (time: number) => void) => {
  for (let time = 0; time < seconds; time += 1 / 60) {
    zip.step(1 / 60);
    onFrame?.(time);
  }
};

const openSegments = (zip: Zip) =>
  [...zip.profile].map((gap, index) => (gap > 0.01 ? index : -1));

describe("swag zip", () => {
  it("rests shut and asleep", () => {
    const zip = createZip();
    expect(zip.open).toBe(0);
    expect(zip.isActive()).toBe(false);
  });

  it("unzips outward from the middle in a run of pops", () => {
    const zip = createZip();
    zip.setPull(ZIP_OPEN_PULL);
    const opened: number[][] = [];
    run(zip, 0.6, () => {
      opened.push(openSegments(zip).filter((index) => index >= 0));
    });
    // The first segments to part are in the middle.
    const first = opened.find((frame) => frame.length > 0) ?? [];
    for (const index of first) {
      expect(Math.abs(index - ZIP_SEGMENTS / 2)).toBeLessThan(ZIP_SEGMENTS / 4);
    }
    // Then more part over a few frames, not all at once.
    const counts = opened.map((frame) => frame.length);
    const growth = new Set(counts.filter((count) => count > 0));
    expect(growth.size).toBeGreaterThan(2);
    // Wide open in the middle, welded at the ends.
    expect(zip.open).toBeGreaterThan(0.85);
    expect(zip.profile[0]).toBeLessThan(0.25);
    expect(zip.profile[ZIP_SEGMENTS - 1]).toBeLessThan(0.25);
  });

  it("unzips the full width for a peek, parting only a little", () => {
    const zip = createZip();
    zip.setPull(ZIP_PEEK_PULL);
    run(zip, 0.8);
    expect(zip.open).toBeGreaterThan(0.3);
    expect(zip.open).toBeLessThan(0.65);
    for (const gap of zip.profile) {
      expect(gap).toBeGreaterThan(0.01);
    }
  });

  it("presses shut from one end to the other", () => {
    const zip = createZip();
    zip.setPull(ZIP_OPEN_PULL);
    run(zip, 0.8);
    zip.setPull(0);
    // Partway: the left end is shut while the right still gapes.
    run(zip, 0.3);
    const left = zip.profile.slice(0, ZIP_SEGMENTS / 4);
    const right = zip.profile.slice((ZIP_SEGMENTS * 3) / 4);
    expect(Math.max(...left)).toBe(0);
    expect(Math.max(...right)).toBeGreaterThan(0.05);
    expect(zip.slider).toBeGreaterThan(0);
    run(zip, 1);
    expect(zip.open).toBe(0);
    expect(zip.slider).toBe(-1);
    expect(zip.isActive()).toBe(false);
  });

  it("jumps at once for reduced motion", () => {
    const zip = createZip();
    zip.jump(ZIP_OPEN_PULL);
    expect(zip.open).toBeGreaterThan(0.85);
    zip.jump(0);
    expect(zip.open).toBe(0);
  });

  it("eases the closing stroke without reversing or extending its duration", () => {
    const zip = createZip(ZIP_OPEN_PULL);
    zip.setPull(0);
    const positions: number[] = [];
    run(zip, 0.6, () => {
      if (zip.slider >= 0) {
        positions.push(zip.slider);
      }
    });
    const distances = positions
      .slice(1)
      .map((position, index) => position - (positions[index] ?? 0));
    expect(distances.every((distance) => distance >= 0)).toBe(true);
    const peak = Math.max(...distances);
    expect(distances[0]).toBeLessThan(peak * 0.5);
    expect(distances.at(-1)).toBeLessThan(peak * 0.6);
    run(zip, 0.1);
    expect(zip.slider).toBe(-1);
    expect(zip.open).toBe(0);
    expect(zip.isActive()).toBe(false);
  });

  it("can reopen and restart an interrupted closing stroke", () => {
    const zip = createZip(ZIP_OPEN_PULL);
    zip.setPull(0);
    run(zip, 0.3);
    zip.setPull(ZIP_OPEN_PULL);
    expect(zip.slider).toBe(-1);
    run(zip, 0.5);
    expect(zip.open).toBeGreaterThan(0.85);
    zip.setPull(0);
    expect(zip.slider).toBe(0);
    run(zip, 0.8);
    expect(zip.open).toBe(0);
    expect(zip.isActive()).toBe(false);
  });
});
