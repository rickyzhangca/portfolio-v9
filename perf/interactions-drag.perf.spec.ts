import { expect } from "@playwright/test";
import type { DurationSignal } from "./performance-support";
import { test, waitForStableBox } from "./performance-support";
import {
  CONTINUOUS_DRAG_STEPS,
  CURSOR_GRABBING_PATTERN,
  RAPID_INTERACTION_CYCLES,
  SAMPLE_COUNT_ANNOTATION,
  prepareCanvasForInteraction,
  measureInteractionFeedback,
  measureCanvasReady,
  saveSamples,
  closeGitHubStack,
} from "./interactions-support";

test.setTimeout(120_000);

test("continuous single-card drag", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "1" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const card = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const draggableGroup = page.locator('[data-card-stack-id="github-stack"]');
  await expect(card).toBeVisible();
  await waitForStableBox(card);

  const initialBounds = await card.boundingBox();
  if (!initialBounds) {
    throw new Error("GitHub stack cover has no rendered bounds");
  }
  const startX = initialBounds.x + initialBounds.width / 2;
  const startY = initialBounds.y + initialBounds.height / 2;
  const deltaX = 220;
  const deltaY = 150;
  const token = await lab.startCapture("continuous-card-drag", "github-stack");

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  let feedback: DurationSignal | null = null;
  try {
    for (let index = 1; index <= CONTINUOUS_DRAG_STEPS; index += 1) {
      const progress = index / CONTINUOUS_DRAG_STEPS;
      // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
      await page.mouse.move(
        startX + deltaX * progress,
        startY + deltaY * progress
      );
      if (index === 1) {
        await expect(draggableGroup).toHaveClass(CURSOR_GRABBING_PATTERN);
        feedback = await measureInteractionFeedback(
          lab,
          token,
          "GitHub card stack enters cursor-grabbing state"
        );
      }
      await page.waitForTimeout(12);
    }
  } finally {
    await page.mouse.up();
  }

  if (!feedback) {
    throw new Error("Card drag did not produce its first-feedback signal");
  }
  await expect(draggableGroup).not.toHaveClass(CURSOR_GRABBING_PATTERN);
  await expect(card).toHaveAttribute("aria-expanded", "false");
  const finalBounds = await card.boundingBox();
  expect(finalBounds).not.toBeNull();
  if (!finalBounds) {
    throw new Error(
      "GitHub stack cover lost its rendered bounds after dragging"
    );
  }
  expect(
    Math.abs(finalBounds.x - initialBounds.x) +
      Math.abs(finalBounds.y - initialBounds.y)
  ).toBeGreaterThan(100);
  await waitForStableBox(card);
  const ready = await measureCanvasReady(
    lab,
    token,
    "Dragged GitHub card has a committed, stable position"
  );
  const sample = await lab.finishCapture(
    token,
    "continuous-card-drag",
    "github-stack",
    feedback,
    ready,
    {
      pointerMoveSteps: CONTINUOUS_DRAG_STEPS,
      dragDeltaX: deltaX,
      dragDeltaY: deltaY,
      cardId: "github-stack",
    }
  );
  await saveSamples(lab, [sample]);
});

test("rapid open, close, and pan there and back", {
  annotation: { type: SAMPLE_COUNT_ANNOTATION, description: "1" },
}, async ({ page, lab }) => {
  await prepareCanvasForInteraction(page);
  const githubToggle = page.getByRole("button", {
    name: "Toggle GitHub",
    exact: true,
  });
  const content = page.locator(".react-transform-component");
  const restingTransform = await content.evaluate(
    (element) => (element as HTMLElement).style.transform
  );
  const token = await lab.startCapture(
    "rapid-open-close-pan",
    "repeated-cycle"
  );
  let feedback: DurationSignal | null = null;

  for (let cycle = 0; cycle < RAPID_INTERACTION_CYCLES; cycle += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each step depends on the browser state left by the previous one
    await githubToggle.click();
    await expect(githubToggle).toHaveAttribute("aria-expanded", "true");
    if (feedback === null) {
      feedback = await measureInteractionFeedback(
        lab,
        token,
        "First GitHub cover aria-expanded becomes true"
      );
    }

    await closeGitHubStack(page, githubToggle);
    await page.mouse.move(20, 20);
    await page.mouse.wheel(9, 8);
    await expect
      .poll(() =>
        content.evaluate((element) => (element as HTMLElement).style.transform)
      )
      .not.toBe(restingTransform);
    await page.mouse.wheel(-9, -8);
    await expect
      .poll(() =>
        content.evaluate((element) => (element as HTMLElement).style.transform)
      )
      .toBe(restingTransform);
  }

  if (!feedback) {
    throw new Error("Rapid interaction workload did not produce feedback");
  }
  const ready = await measureCanvasReady(
    lab,
    token,
    "Camera is back at rest after all repeated cycles"
  );
  const sample = await lab.finishCapture(
    token,
    "rapid-open-close-pan",
    "repeated-cycle",
    feedback,
    ready,
    {
      cycles: RAPID_INTERACTION_CYCLES,
      actionsPerCycle: "open GitHub, Escape close, wheel pan and back",
      wheelDeltaX: 9,
      wheelDeltaY: 8,
    }
  );
  await saveSamples(lab, [sample]);
});
