import { expect } from "@playwright/test";
import { test, waitForCanvasEntrance } from "./fixtures";

const BAKE_NAME = /(?:arrowhead|basic-dart)-(?:maps|prt)/u;

test.use({
  channel: "chromium",
  enableLamp: true,
  launchOptions: { args: ["--enable-unsafe-webgpu"] },
});
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "requires desktop WebGPU"
);

test("the desk fetches the second paper plane bake only when selected", async ({
  page,
}) => {
  const bakes = new Set<string>();
  page.on("request", (request) => {
    const name = BAKE_NAME.exec(request.url())?.[0];
    if (name) {
      bakes.add(name);
    }
  });
  await page.goto("/");
  await waitForCanvasEntrance(page);
  test.skip(
    !(await page.getByRole("radiogroup", { name: "Color scheme" }).count()),
    "WebGPU adapter unavailable"
  );
  expect([...bakes].sort()).toEqual(["arrowhead-maps", "arrowhead-prt"]);

  await page.getByRole("button", { name: "Playground" }).click();
  await page.getByRole("radio", { name: "Variants" }).click();
  const dart = page.getByRole("checkbox", { name: "Basic dart" });
  await dart.click();
  await expect(dart).toBeChecked();
  await expect
    .poll(() => [...bakes].sort())
    .toEqual([
      "arrowhead-maps",
      "arrowhead-prt",
      "basic-dart-maps",
      "basic-dart-prt",
    ]);
});
