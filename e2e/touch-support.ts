import type { Page } from "@playwright/test";

export const readCamera = (page: Page) =>
  page.evaluate(() => {
    const content = document.querySelector(".react-transform-component");
    if (!content) {
      throw new Error("Canvas content is missing");
    }
    const matrix = new DOMMatrix(getComputedStyle(content).transform);
    return { x: Math.round(matrix.e), y: Math.round(matrix.f) };
  });

export const centerOf = async (page: Page, name: string) => {
  const bounds = await page
    .getByRole("button", { name, exact: true })
    .boundingBox();
  if (!bounds) {
    throw new Error(`${name} has no rendered bounds`);
  }
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
};
