import type { CDPSession, Page } from "@playwright/test";
import { test as base } from "@playwright/test";
import { BLOCKED_EXTERNAL_URL_PATTERNS } from "./performance-constants";
import { ChromiumHeapSampler } from "./performance-heap";
import { createBrowserRecorder } from "./performance-recorder";
import { createLab } from "./performance-lab";
import type { PerformanceLab } from "./performance-sample-types";

export type {
  DurationSignal,
  PerformanceLab,
  PerformanceSample,
} from "./performance-sample-types";
export { waitForStableBox } from "./performance-stable-box";

const getInitialSeed = (): number => {
  const rawSeed = process.env.PERF_SEED ?? "portfolio-perf-2026";
  const seedModulus = 2_147_483_647;
  let seed = 0;
  for (const character of rawSeed) {
    seed = (seed * 33 + character.charCodeAt(0)) % seedModulus;
  }
  return seed || 1;
};

const installDeterministicFixtures = async (
  page: Page,
  cdp: CDPSession
): Promise<void> => {
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  await cdp.send("Network.setBlockedURLs", {
    urls: BLOCKED_EXTERNAL_URL_PATTERNS,
  });
  await page.addInitScript((seed) => {
    const modulus = 2_147_483_647;
    let state = seed % modulus;
    if (state <= 0) {
      state += modulus - 1;
    }
    Math.random = () => {
      state = (state * 16_807) % modulus;
      return (state - 1) / (modulus - 1);
    };
  }, getInitialSeed());
  await createBrowserRecorder(page);
};

export const test = base.extend<{ lab: PerformanceLab }>({
  lab: async ({ page, browser }, use, testInfo) => {
    const cdp = await page.context().newCDPSession(page);
    const heapSampler = new ChromiumHeapSampler(cdp);
    let lab: PerformanceLab | null = null;
    try {
      await installDeterministicFixtures(page, cdp);
      await cdp.send("Runtime.enable");
      await heapSampler.start();
      lab = await createLab(page, browser, cdp, heapSampler, testInfo);
      await use(lab);
    } finally {
      if (lab) {
        await lab.cleanup();
      } else {
        await heapSampler.stop();
        await cdp.detach().catch(() => undefined);
      }
    }
  },
});
