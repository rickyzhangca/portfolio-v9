import { describe, expect, it } from "vitest";
import { NOCTURNE_AMBIENT_LINEAR, NOCTURNE_AMBIENT_TINT } from "./lighting-rig";
import { buildLitShaderCode, RECEIVER_SHADOW_WGSL } from "./receiver-shadows";
import {
  agxTonemapLinear,
  linearToSrgb,
  STUDIO_RIG_WGSL,
  srgbToLinear,
  toneMapLinearToSrgb,
} from "./studio-rig-wgsl";

describe("Linear-HDR sRGB conversion and Analytic AgX Punchy invariants", () => {
  it("round-trips piecewise sRGB <-> linear accurately across [0, 1]", () => {
    expect(srgbToLinear([0, 0, 0])).toEqual([0, 0, 0]);
    expect(linearToSrgb([0, 0, 0])).toEqual([0, 0, 0]);
    expect(srgbToLinear([1, 1, 1])).toEqual([1, 1, 1]);
    for (const channel of linearToSrgb([1, 1, 1])) {
      expect(channel).toBeCloseTo(1, 6);
    }

    const samples: [number, number, number][] = [
      [0.0314, 0.0392, 0.0549],
      [16 / 255, 185 / 255, 129 / 255],
      [0.5, 0.25, 0.85],
    ];
    for (const sample of samples) {
      const roundTripped = linearToSrgb(srgbToLinear(sample));
      expect(roundTripped[0]).toBeCloseTo(sample[0], 5);
      expect(roundTripped[1]).toBeCloseTo(sample[1], 5);
      expect(roundTripped[2]).toBeCloseTo(sample[2], 5);
    }
  });

  it("maps pure black hdr = (0,0,0) to exact (0,0,0) with zero lift", () => {
    expect(agxTonemapLinear([0, 0, 0])).toEqual([0, 0, 0]);
    expect(toneMapLinearToSrgb([0, 0, 0])).toEqual([0, 0, 0]);
    expect(toneMapLinearToSrgb([-0.2, 0, -1])).toEqual([0, 0, 0]);
  });

  it("keeps a flat white surface under Nocturne ambient in the moody 18-23% sRGB pocket", () => {
    const whiteTopHdr: [number, number, number] = [
      0.9 * NOCTURNE_AMBIENT_LINEAR * NOCTURNE_AMBIENT_TINT[0],
      0.9 * NOCTURNE_AMBIENT_LINEAR * NOCTURNE_AMBIENT_TINT[1],
      0.9 * NOCTURNE_AMBIENT_LINEAR * NOCTURNE_AMBIENT_TINT[2],
    ];
    const srgb = toneMapLinearToSrgb(whiteTopHdr);
    for (const channel of srgb) {
      expect(channel).toBeGreaterThanOrEqual(0.17);
      expect(channel).toBeLessThanOrEqual(0.24);
    }
    // Preserves cool nocturnal tint (B > G > R).
    expect(srgb[2]).toBeGreaterThan(srgb[1]);
    expect(srgb[1]).toBeGreaterThan(srgb[0]);
  });

  it("preserves midtone saturation cleanly without muddy desaturation", () => {
    const red = toneMapLinearToSrgb([0.5, 0.02, 0.02]);
    expect(red[0]).toBeGreaterThan(0.7);
    expect(red[0] - red[1]).toBeGreaterThan(0.5);

    const emeraldLin = srgbToLinear([16 / 255, 185 / 255, 129 / 255]);
    const emerald = toneMapLinearToSrgb([
      emeraldLin[0] * 0.5,
      emeraldLin[1] * 0.5,
      emeraldLin[2] * 0.5,
    ]);
    expect(emerald[1]).toBeGreaterThan(0.55);
    expect(emerald[1] - emerald[0]).toBeGreaterThan(0.5);
  });

  it("rolls off bright HDR speculars (2.5 -> 10.0) monotonically toward 0.98 without harsh clipping", () => {
    let previous = -1;
    for (let i = 0; i <= 200; i += 1) {
      const value = (i / 200) ** 2 * 16;
      const [mapped] = toneMapLinearToSrgb([value, value, value]);
      expect(mapped).toBeGreaterThanOrEqual(previous - 1e-6);
      previous = mapped;
    }

    const spec25 = toneMapLinearToSrgb([2.5, 2.3, 2.05]);
    expect(spec25[0]).toBeGreaterThan(0.89);
    expect(spec25[0]).toBeLessThan(0.98);
    // Warm specular preserves warm hue ordering while gently rolling toward white.
    expect(spec25[0]).toBeGreaterThan(spec25[1]);
    expect(spec25[1]).toBeGreaterThan(spec25[2]);

    const spec10 = toneMapLinearToSrgb([10, 10, 10]);
    expect(spec10[0]).toBeGreaterThan(0.97);
    expect(spec10[0]).toBeLessThanOrEqual(0.995);
  });

  it("exports unified WGSL helpers and builds combined lit shader preludes without duplication", () => {
    expect(STUDIO_RIG_WGSL).toContain("struct StudioRig");
    expect(STUDIO_RIG_WGSL).toContain("struct StudioLighting");
    expect(STUDIO_RIG_WGSL).toContain("fn rigSrgbToLinear(");
    expect(STUDIO_RIG_WGSL).toContain("fn rigLinearToSrgb(");
    expect(STUDIO_RIG_WGSL).toContain("fn rigAgxTonemap(");
    expect(STUDIO_RIG_WGSL).toContain("fn rigToneMapLinearToSrgb(");
    expect(STUDIO_RIG_WGSL).toContain("fn evalStudioSoftboxDir(");
    expect(STUDIO_RIG_WGSL).toContain("fn evalNocturneIrradiance(");
    expect(STUDIO_RIG_WGSL).toContain("fn evalDirectionalCutRim(");
    // Receiver shadow prelude stays separate so concatenating both never collides.
    expect(RECEIVER_SHADOW_WGSL).not.toContain("struct StudioRig");

    const combined = buildLitShaderCode(
      "@fragment fn fs() -> @location(0) vec4f { return vec4f(0.0); }"
    );
    expect(combined).toContain("struct ShadowCaster");
    expect(combined).toContain("struct StudioRig");
    expect(combined).toContain("@fragment fn fs()");
  });

  it("calibrates 2-light dark-studio fill and refined grazing rim exposure in WGSL", () => {
    expect(STUDIO_RIG_WGSL).toContain("vec3f(0.90, 0.94, 1.0) * 0.21");
    expect(STUDIO_RIG_WGSL).toContain(
      "0.72 + 0.28 * max(dot(nn, normalize(rig.softbox.xyz)), 0.0)"
    );
    expect(STUDIO_RIG_WGSL).toContain("140.0 / max(screenScale, 0.25)");
    expect(STUDIO_RIG_WGSL).toContain(
      "0.26 + 1.45 * rigSafePow(horizAlign, 1.25)"
    );
    expect(STUDIO_RIG_WGSL).toContain("rigSafePow(facing, 2.0)");
    expect(STUDIO_RIG_WGSL).toContain("0.48 * glowGain * vis");

    // Soft overhead fill (~0.20-0.25 linear on +Z white) maps cleanly into 54-60% sRGB
    // while grazing horizon bevels (~1.1-1.5 linear) roll off into 82-88% sRGB without clipping.
    const flatTopSrgb = toneMapLinearToSrgb([0.22, 0.225, 0.235]);
    for (const channel of flatTopSrgb) {
      expect(channel).toBeGreaterThanOrEqual(0.54);
      expect(channel).toBeLessThanOrEqual(0.62);
    }
    const litBevelSrgb = toneMapLinearToSrgb([1.25, 1.24, 1.22]);
    for (const channel of litBevelSrgb) {
      expect(channel).toBeGreaterThanOrEqual(0.82);
      expect(channel).toBeLessThanOrEqual(0.9);
    }
  });
});
