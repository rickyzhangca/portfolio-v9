import type { Page } from "@playwright/test";

export const waitForPinnedFonts = async (page: Page) => {
  await page.evaluate(async () => {
    const loadedFaces = await Promise.all([
      document.fonts.load('16px "Allo"', "Canvas visuals"),
      document.fonts.load('italic 16px "Allo"', "Canvas visuals"),
      document.fonts.load('16px "Playpen Sans"', "Canvas visuals"),
    ]);
    await document.fonts.ready;
    const areFontsLoaded = loadedFaces.every((faces) =>
      faces.some((font) => font.status === "loaded")
    );
    if (!areFontsLoaded) {
      throw new Error("Pinned visual font fixtures did not load");
    }
  });
};
