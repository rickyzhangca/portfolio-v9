import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useViewportConfig } from "./use-viewport-config";

describe("useViewportConfig", () => {
  it("returns effective repulsion config based on base config", () => {
    const { result } = renderHook(() =>
      useViewportConfig({
        viewportDimensions: { width: 1920, height: 1080 },
        baseRepulsionConfig: { radiusPx: 200, strengthPx: 50 },
      })
    );

    expect(result.current.effectiveRepulsionConfig.radiusPx).toBeGreaterThan(
      200
    );
    expect(result.current.effectiveRepulsionConfig.strengthPx).toBeGreaterThan(
      50
    );
  });

  it("uses the larger of base or modal config values", () => {
    const { result } = renderHook(() =>
      useViewportConfig({
        viewportDimensions: { width: 500, height: 500 },
        baseRepulsionConfig: { radiusPx: 2000, strengthPx: 500 },
      })
    );

    expect(result.current.effectiveRepulsionConfig.radiusPx).toBe(2000);
    expect(result.current.effectiveRepulsionConfig.strengthPx).toBe(500);
  });
});
