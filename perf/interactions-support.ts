import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import type {
  DurationSignal,
  PerformanceLab,
  PerformanceSample,
} from "./performance-support";
import { waitForStableBox } from "./performance-support";

export const GITHUB_NOTE =
  "Exploring AI × design system, just getting started ;-)";
export const SWAG_ITEM_COUNT = 102;
export const CONTINUOUS_PAN_STEPS = 72;
export const CONTINUOUS_DRAG_STEPS = 48;
export const TOGGLE_LABEL_PATTERN = /^Toggle /u;
export const CURSOR_GRABBING_PATTERN = /cursor-grabbing/u;
export const RAPID_INTERACTION_CYCLES = Number(
  process.env.PERF_RAPID_CYCLES ?? "4"
);
export const SAMPLE_COUNT_ANNOTATION = "performance-sample-count";
if (
  !Number.isInteger(RAPID_INTERACTION_CYCLES) ||
  RAPID_INTERACTION_CYCLES < 1
) {
  throw new Error("PERF_RAPID_CYCLES must be a positive integer");
}

export const gotoHome = async (page: Page): Promise<void> => {
  await page.goto("/");
};

export const prepareCanvasForInteraction = async (
  page: Page
): Promise<void> => {
  await gotoHome(page);
  const toggles = [
    "Toggle GitHub",
    "Toggle Wealthsimple",
    "Toggle Mintlify",
    "Toggle RBC",
    "Toggle Mosaic",
    "Toggle fun projects",
    "Toggle swag collection",
  ].map((name) => page.getByRole("button", { name, exact: true }));

  await Promise.all(
    toggles.map(async (toggle) => {
      await expect(toggle).toBeVisible();
      await waitForStableBox(toggle);
    })
  );
  await page.waitForLoadState("networkidle");
};

export const transformStyle = async (page: Page): Promise<string> =>
  page
    .locator(".react-transform-component")
    .first()
    .evaluate((element) => getComputedStyle(element).transform);

export const panElementIntoView = async (
  page: Page,
  target: Locator
): Promise<void> => {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Performance scenarios require a fixed viewport");
  }

  const bounds = await target.boundingBox();
  if (!bounds) {
    throw new Error("Target has no rendered bounds to pan into view");
  }

  const deltaX = bounds.x + bounds.width / 2 - viewport.width / 2;
  const deltaY = bounds.y + bounds.height / 2 - viewport.height / 2;
  if (Math.abs(deltaX) < 20 && Math.abs(deltaY) < 20) {
    return;
  }

  await page.mouse.move(20, 20);
  await page.mouse.wheel(deltaX, deltaY);
  // Lazy media may change its height after entry; visibility, not a fixed center,
  // is the contract needed to start loading and measure playback readiness.
  await expect(target).toBeInViewport();
};

export const measureInteractionFeedback = async (
  lab: PerformanceLab,
  token: Awaited<ReturnType<PerformanceLab["startCapture"]>>,
  signal: string
): Promise<DurationSignal> => ({
  durationMs: await lab.elapsedMs(token),
  signal,
});

export const measureCanvasReady = async (
  lab: PerformanceLab,
  token: Awaited<ReturnType<PerformanceLab["startCapture"]>>,
  signal: string
): Promise<DurationSignal> => ({
  durationMs: await lab.elapsedMs(token),
  signal,
});

export const saveSamples = async (
  lab: PerformanceLab,
  samples: PerformanceSample[]
): Promise<void> => {
  await lab.attachSamples(samples);
};

export const closeGitHubStack = async (
  page: Page,
  githubToggle: Locator
): Promise<void> => {
  await page.keyboard.press("Escape");
  await expect(githubToggle).toHaveAttribute("aria-expanded", "false");
};

export const openGitHubStack = async (
  page: Page,
  lab: PerformanceLab,
  samples: PerformanceSample[],
  phase: string
): Promise<void> => {
  const githubToggle = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const stack = page.locator('[data-card-stack-id="github-stack"]');
  const note = page.getByText(GITHUB_NOTE, { exact: true });
  const token = await lab.startCapture("github-stack", phase);

  await githubToggle.click();
  await expect(githubToggle).toHaveAttribute("aria-expanded", "true");
  await expect(stack).toHaveAttribute("data-expanded", "true");
  const feedback = await measureInteractionFeedback(
    lab,
    token,
    "GitHub cover aria-expanded becomes true"
  );

  await expect(note).toBeVisible();
  await waitForStableBox(note);
  const ready = await measureCanvasReady(
    lab,
    token,
    "GitHub stack content is present and its animated layout has settled"
  );
  samples.push(
    await lab.finishCapture(token, "github-stack", phase, feedback, ready, {
      interaction: "open GitHub stack",
      childCards: 1,
    })
  );
};
