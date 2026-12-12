import type { Page } from "@playwright/test";

export const waitForVisualFonts = async (page: Page) => {
  await page.evaluate(async () => {
    const pendingFaces = [
      document.fonts.load('16px "Allo"', "Canvas visuals"),
      document.fonts.load('italic 16px "Allo"', "Canvas visuals"),
    ];
    const handwriting = document.querySelector(".font-hand")?.textContent;
    if (handwriting) {
      pendingFaces.push(
        document.fonts.load('14px "Playpen Sans"', handwriting)
      );
    }

    const loadedFaces = await Promise.all(pendingFaces);
    await document.fonts.ready;
    const areFontsLoaded = loadedFaces.every((faces) =>
      faces.some((font) => font.status === "loaded")
    );
    if (!areFontsLoaded) {
      throw new Error("Local visual fonts did not load");
    }
  });
};
