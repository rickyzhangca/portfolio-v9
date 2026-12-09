import { describe, expect, it } from "vitest";
import {
  clampSlideIndex,
  clampStationIndex,
  findProjectIndexById,
  findProjectIndexByTitle,
  formatGlowRgbCss,
  MOSS_STATION_COUNT,
  stepStationIndex,
  wrapSlideIndex,
  wrapStationIndex,
} from "@/lib/moss-project";
import { funProjects } from "@/scenes/data/fun-projects";
import { mossProjects } from "@/scenes/data/moss-projects";

const HTTPS_URL = /^https:\/\//u;

describe("mossProjects catalogue", () => {
  it("aligns 1-to-1 in length, order, title, icon, and status with funProjects", () => {
    expect(mossProjects).toHaveLength(MOSS_STATION_COUNT);
    expect(mossProjects).toHaveLength(funProjects.length);

    for (let i = 0; i < funProjects.length; i += 1) {
      const funItem = funProjects[i];
      const mossItem = mossProjects[i];
      expect(mossItem?.title).toBe(funItem?.title);
      expect(mossItem?.icon).toBe(funItem?.icon);
      expect(mossItem?.status).toBe(funItem?.status);
    }
  });

  it("assigns unique non-empty ids, clean summaries, valid URLs, and normalized glow colors", () => {
    const ids = new Set<string>();

    for (const project of mossProjects) {
      expect(project.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(project.id)).toBe(false);
      ids.add(project.id);

      expect(project.summary.trim().length).toBeGreaterThan(20);
      expect(project.summary).not.toContain("—");

      expect(project.primaryLink.label.trim().length).toBeGreaterThan(0);
      expect(project.primaryLink.url).toMatch(HTTPS_URL);

      if (project.secondaryLink) {
        expect(project.secondaryLink.label.trim().length).toBeGreaterThan(0);
        expect(project.secondaryLink.url).toMatch(HTTPS_URL);
      }

      for (const channel of project.glowColor) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
  });

  it("provides the expected slide counts and media kinds for each project", () => {
    const expectedCounts = [1, 1, 2, 1, 1, 2, 1, 2, 2];
    expect(mossProjects.map((project) => project.slides.length)).toEqual(
      expectedCounts
    );

    for (const project of mossProjects) {
      for (const slide of project.slides) {
        expect(slide.src.length).toBeGreaterThan(0);
        expect(slide.label.trim().length).toBeGreaterThan(0);
      }
    }

    const slidesProject = mossProjects.at(8);
    expect(slidesProject?.slides[0]?.kind).toBe("video");
    if (slidesProject?.slides[0]?.kind === "video") {
      expect(slidesProject.slides[0].poster).toBeTruthy();
    }
    expect(slidesProject?.slides[1]?.kind).toBe("image");

    const appleProject = mossProjects.at(2);
    expect(appleProject?.secondaryLink?.url).toBe(
      "https://apple-summary-slides.vercel.app/"
    );
  });
});

describe("station and slide index helpers", () => {
  it("clamps station indices within bounds and handles edge cases", () => {
    expect(clampStationIndex(0, 9)).toBe(0);
    expect(clampStationIndex(4, 9)).toBe(4);
    expect(clampStationIndex(8, 9)).toBe(8);
    expect(clampStationIndex(-3, 9)).toBe(0);
    expect(clampStationIndex(99, 9)).toBe(8);
    expect(clampStationIndex(2.9, 9)).toBe(2);
    expect(clampStationIndex(Number.NaN, 9)).toBe(0);
    expect(clampStationIndex(Number.POSITIVE_INFINITY, 9)).toBe(0);
    expect(clampStationIndex(3, 0)).toBe(0);
    expect(clampStationIndex(3, -4)).toBe(0);
  });

  it("wraps station indices cleanly across positive and negative boundaries", () => {
    expect(wrapStationIndex(0, 9)).toBe(0);
    expect(wrapStationIndex(8, 9)).toBe(8);
    expect(wrapStationIndex(9, 9)).toBe(0);
    expect(wrapStationIndex(11, 9)).toBe(2);
    expect(wrapStationIndex(-1, 9)).toBe(8);
    expect(wrapStationIndex(-10, 9)).toBe(8);
    expect(wrapStationIndex(Number.NaN, 9)).toBe(0);
    expect(wrapStationIndex(1, 0)).toBe(0);
  });

  it("steps station indices with wrapping or clamping", () => {
    expect(stepStationIndex(0, -1, 9)).toBe(8);
    expect(stepStationIndex(8, 1, 9)).toBe(0);
    expect(stepStationIndex(3, 2, 9)).toBe(5);
    expect(stepStationIndex(0, -1, 9, false)).toBe(0);
    expect(stepStationIndex(8, 1, 9, false)).toBe(8);
    expect(stepStationIndex(2, 3, 0)).toBe(0);
  });

  it("clamps and wraps slide indices", () => {
    expect(clampSlideIndex(-1, 2)).toBe(0);
    expect(clampSlideIndex(5, 2)).toBe(1);
    expect(wrapSlideIndex(-1, 2)).toBe(1);
    expect(wrapSlideIndex(2, 2)).toBe(0);
    expect(wrapSlideIndex(0, 1)).toBe(0);
  });

  it("finds projects by id and title", () => {
    expect(findProjectIndexById(mossProjects, "fpsr")).toBe(0);
    expect(findProjectIndexById(mossProjects, "slides")).toBe(8);
    expect(findProjectIndexById(mossProjects, "missing")).toBe(-1);

    expect(findProjectIndexByTitle(mossProjects, "Apple summary slides")).toBe(
      2
    );
    expect(findProjectIndexByTitle(mossProjects, "SVGOUI")).toBe(3);
    expect(findProjectIndexByTitle(mossProjects, "Unknown")).toBe(-1);
  });

  it("formats normalized glow colors as CSS rgb strings", () => {
    expect(formatGlowRgbCss([1, 0.5, 0])).toBe("rgb(255 128 0)");
    expect(formatGlowRgbCss([0.5, 0.25, 1], 0.4)).toBe("rgb(128 64 255 / 0.4)");
    expect(formatGlowRgbCss([-0.2, 1.4, Number.NaN], 1.5)).toBe(
      "rgb(0 255 0 / 1)"
    );
  });
});
