import { describe, expect, it } from "vitest";
import { DEFAULT_FAN_CONFIG } from "@/lib/fan";
import {
  createMockCard,
  createMockCover,
  createMockStack,
} from "@/test-utils/test-helpers";
import { getAutoPanTarget } from "./auto-pan";

describe("getAutoPanTarget - content fits viewport", () => {
  it("returns null when expanded stack with cover and stack fits within viewport", () => {
    const cover = createMockCover("cover", 200, 300);
    const stack = [
      createMockCard("p1", 100, 150),
      createMockCard("p2", 100, 150),
    ];
    const stackItem = createMockStack("s1", 0, 0, 1, cover, stack);

    const result = getAutoPanTarget(
      stackItem,
      DEFAULT_FAN_CONFIG,
      { scale: 1, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).toBeNull();
  });

  it("returns null when content fits within viewport", () => {
    const cover = createMockCover("cover", 100, 100);
    const stackItem = createMockStack("s1", 400, 400, 1, cover, []);

    const result = getAutoPanTarget(
      stackItem,
      DEFAULT_FAN_CONFIG,
      { scale: 1, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).toBeNull();
  });

  it("returns null when content fits with small scale", () => {
    const cover = createMockCover("cover", 100, 100);
    const stackItem = createMockStack("s1", 100, 100, 1, cover, []);

    const result = getAutoPanTarget(
      stackItem,
      DEFAULT_FAN_CONFIG,
      { scale: 0.5, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).toBeNull();
  });

  it("returns null for empty stack", () => {
    const stackItem = createMockStack("s1", 0, 0);
    // createMockStack already has a cover, so we need to override
    stackItem.cover = {
      ...stackItem.cover,
      size: { width: 100, height: 100 },
    };

    const result = getAutoPanTarget(
      stackItem,
      DEFAULT_FAN_CONFIG,
      { scale: 1, positionX: 0, positionY: 0 },
      1920,
      1080
    );

    expect(result).toBeNull();
  });
});
