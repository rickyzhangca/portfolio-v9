import { expect } from "@playwright/test";
import type { PerformanceSample } from "./performance-support";
import { test, waitForStableBox } from "./performance-support";
import {
  GITHUB_NOTE,
  SWAG_ITEM_COUNT,
  CONTINUOUS_PAN_STEPS,
  TOGGLE_LABEL_PATTERN,
  SAMPLE_COUNT_ANNOTATION,
  gotoHome,
  prepareCanvasForInteraction,
  panElementIntoView,
  measureInteractionFeedback,
  measureCanvasReady,
  saveSamples,
  closeGitHubStack,
  openGitHubStack,
} from "./interactions-support";
import {
  openWealthsimpleStack,
  spinWheelPan,
} from "./interactions-media-support";

test.setTimeout(120_000);

test("initial canvas load", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "1" },
}, async ({ page, lab }) => {
  await gotoHome(page);
  const token = await lab.initialCapture();
  const githubToggle = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const toggles = page.getByRole("button", { name: TOGGLE_LABEL_PATTERN });
  const playground = page.getByRole("button", {
    name: "Open playground",
    exact: true,
  });

  await expect(githubToggle).toBeVisible();
  await expect(toggles).toHaveCount(8);
  await expect(playground).toBeVisible();
  const paintFeedback = await lab.firstContentfulPaint(token);
  const feedback =
    paintFeedback ??
    (await measureInteractionFeedback(
      lab,
      token,
      "First visible GitHub cover"
    ));
  await waitForStableBox(githubToggle);
  const ready = await measureCanvasReady(
    lab,
    token,
    "Eight stack controls and playground control are rendered"
  );
  const sample = await lab.finishCapture(
    token,
    "initial-load",
    "cold",
    feedback,
    ready,
    {
      expectedStackControls: 8,
      expectedToggleButtons: 8,
      initialResetDisabled: true,
    }
  );
  await saveSamples(lab, [sample]);
});

test("cold and warm GitHub stack expansion", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "2" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const samples: PerformanceSample[] = [];
  const githubToggle = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });

  await expect(githubToggle).toHaveAttribute("aria-expanded", "false");
  await openGitHubStack(page, lab, samples, "cold");
  await closeGitHubStack(page, githubToggle);
  await waitForStableBox(page.getByText(GITHUB_NOTE, { exact: true }));
  await openGitHubStack(page, lab, samples, "warm");
  await saveSamples(lab, samples);
});

test("cold and warm image-rich Wealthsimple expansion", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "2" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const wealthsimpleToggle = page.getByRole("button", {
    name: "Toggle Wealthsimple",
    exact: true,
  });
  await panElementIntoView(page, wealthsimpleToggle);
  await page.waitForLoadState("networkidle");
  await expect(wealthsimpleToggle).toHaveAttribute("aria-expanded", "false");

  const samples: PerformanceSample[] = [];
  await openWealthsimpleStack(page, lab, samples, "cold");
  await page.keyboard.press("Escape");
  await expect(wealthsimpleToggle).toHaveAttribute("aria-expanded", "false");
  await waitForStableBox(wealthsimpleToggle);
  await openWealthsimpleStack(page, lab, samples, "warm");
  await saveSamples(lab, samples);
});

test("102-item Swag expansion with continuous pan", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "1" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const swagToggle = page.getByRole("button", {
    name: "Toggle swag collection",
    exact: true,
  });
  const swagStack = page.locator('[data-swag-stack-id="swag-stack"]');
  await panElementIntoView(page, swagToggle);
  await page.waitForLoadState("networkidle");
  await expect(swagToggle).toHaveAttribute("aria-expanded", "false");

  const token = await lab.startCapture("swag-expansion-pan", "expanded-102");
  await swagToggle.click();
  await expect(swagToggle).toHaveAttribute("aria-expanded", "true");
  await expect(swagStack).toHaveAttribute("data-expanded", "true");
  const feedback = await measureInteractionFeedback(
    lab,
    token,
    "Swag cover aria-expanded becomes true"
  );

  const swagImages = swagStack.locator("img");
  await expect(swagImages).toHaveCount(SWAG_ITEM_COUNT);
  const ready = await measureCanvasReady(
    lab,
    token,
    "All 102 Swag image elements are rendered"
  );
  const { before, after } = await spinWheelPan(page, CONTINUOUS_PAN_STEPS);
  expect(after).not.toBe(before);

  const sample = await lab.finishCapture(
    token,
    "swag-expansion-pan",
    "expanded-102",
    feedback,
    ready,
    {
      itemCount: SWAG_ITEM_COUNT,
      continuousWheelEvents: CONTINUOUS_PAN_STEPS,
      wheelDeltaXPattern: "alternating 3px/2px",
      wheelDeltaY: 4,
    }
  );
  await saveSamples(lab, [sample]);
});
