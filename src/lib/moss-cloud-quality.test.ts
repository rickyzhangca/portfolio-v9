import { describe, expect, it } from "vitest";
import { createMossCloudQuality } from "./moss-cloud-quality";

describe("Moss cloud budget", () => {
  it("lowers resolution only after consecutive expensive GPU frames", () => {
    const quality = createMossCloudQuality();
    for (let i = 0; i < 7; i += 1) {
      quality.sample(12);
    }
    expect(quality.scale).toBe(1);
    quality.sample(8);
    quality.sample(12);
    expect(quality.scale).toBe(1);
    for (let i = 0; i < 7; i += 1) {
      quality.sample(12);
    }
    expect(quality.scale).toBeLessThan(1);
  });

  it("requires a fresh, sustained recovery after flight or resizing", () => {
    const quality = createMossCloudQuality();
    for (let i = 0; i < 8; i += 1) {
      quality.sample(12);
    }
    const reduced = quality.scale;
    for (let i = 0; i < 15; i += 1) {
      quality.sample(4);
    }
    quality.resetSamples();
    quality.sample(4);
    expect(quality.scale).toBe(reduced);
    for (let i = 0; i < 15; i += 1) {
      quality.sample(4);
    }
    expect(quality.scale).toBe(1);
  });
});
