import { describe, expect, it } from "vitest";
import { companyStacks } from "@/scenes/data/companies";
import { writingStack } from "@/scenes/data/writing";
import {
  getProjectPreview,
  getResponsiveImageSources,
} from "./responsive-image";

const SMALL_VARIANT = /-2x\.webp$/u;
const PREVIEW_VARIANT = /-preview\.webp$/u;

const cardImages = [...companyStacks, writingStack].flatMap((stack) => [
  ...("image" in stack.cover.content && stack.cover.content.image
    ? [stack.cover.content.image]
    : []),
  ...stack.stack.flatMap((card) =>
    card.kind === "project" ? [card.content.image] : []
  ),
]);

describe("getResponsiveImageSources", () => {
  it("serves every cover and project screenshot from its 2x copy below 3x", () => {
    // 33 project screenshots and the Thoughts cover; company covers are
    // drawn from vector logos and have no bitmap.
    expect(cardImages).toHaveLength(33 + 1);
    for (const image of cardImages) {
      const { src, srcSet } = getResponsiveImageSources(image);
      expect(src).toMatch(SMALL_VARIANT);
      expect(srcSet).toBe(`${src} 2x, ${image} 3x`);
    }
  });

  it("leaves images without a smaller copy unchanged", () => {
    expect(getResponsiveImageSources("/elsewhere/photo.webp")).toEqual({
      src: "/elsewhere/photo.webp",
    });
  });

  it("uses a separate folded preview for every screenshot and caps compact covers at 2x", () => {
    for (const image of cardImages.slice(0, -1)) {
      const preview = new URL(getProjectPreview(image), "http://localhost");
      expect(preview.pathname).toMatch(PREVIEW_VARIANT);
    }
    const [cover] = cardImages.slice(-1);
    const sources = getResponsiveImageSources(cover, false);
    expect(sources.src).toMatch(SMALL_VARIANT);
    expect(sources.srcSet).toBeUndefined();
  });
});
