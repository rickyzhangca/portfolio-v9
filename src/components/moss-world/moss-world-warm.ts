import { mossProjects } from "@/scenes/data/moss-projects";
import { warmMossRenderer } from "./moss-renderer";

let warmedImages = false;

/**
 * Lightly prewarms project slide images on hover so the first project's screen
 * decodes immediately when Moss World opens.
 */
export const warmMossWorld = (): void => {
  warmMossRenderer();
  if (warmedImages || typeof Image === "undefined") {
    return;
  }
  warmedImages = true;
  for (const project of mossProjects) {
    const [firstSlide] = project.slides;
    if (!firstSlide) {
      continue;
    }
    const src =
      firstSlide.kind === "image" ? firstSlide.src : firstSlide.poster;
    if (src) {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
    }
  }
};
