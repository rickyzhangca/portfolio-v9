import type { Page } from "@playwright/test";

export const waitForVisibleImages = async (page: Page) => {
  await page.evaluate(async () => {
    const images = Array.from(document.images).filter((image) => {
      const bounds = image.getBoundingClientRect();
      if (
        bounds.width <= 0 ||
        bounds.height <= 0 ||
        bounds.right <= 0 ||
        bounds.bottom <= 0 ||
        bounds.left >= window.innerWidth ||
        bounds.top >= window.innerHeight
      ) {
        return false;
      }

      let ancestor = image.parentElement;
      while (ancestor) {
        const style = window.getComputedStyle(ancestor);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.visibility === "collapse" ||
          Number.parseFloat(style.opacity) <= 0
        ) {
          return false;
        }
        ancestor = ancestor.parentElement;
      }
      return window.getComputedStyle(image).visibility !== "hidden";
    });

    await Promise.all(
      images.map(async (image) => {
        if (!image.currentSrc) {
          return;
        }
        if (!image.complete) {
          await new Promise<void>((resolve, reject) => {
            image.addEventListener("load", () => resolve(), { once: true });
            image.addEventListener(
              "error",
              () =>
                reject(
                  new Error(`Visible image failed to load: ${image.currentSrc}`)
                ),
              { once: true }
            );
          });
        }
        if (image.naturalWidth === 0) {
          throw new Error(
            `Visible image has no decoded pixels: ${image.currentSrc}`
          );
        }
        await image.decode();
      })
    );
  });
};
