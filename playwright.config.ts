import { defineConfig, devices, type Project } from "@playwright/test";

const visualTestMatch = "**/visual/**/*.spec.ts";
/**
 * `PW_VISUAL=1` (`pnpm visual:check`, `pnpm visual:update`) adds the visual
 * projects, which compare every state with the shots committed in
 * `e2e/visual/__snapshots__/`. They were taken on macOS with the lockfile's
 * Chromium and only describe that setup: after an OS, Chromium or font
 * change, review `pnpm visual:check` and retake them with `visual:update`.
 */
const includeVisualProjects = process.env.PW_VISUAL === "1";
const useDevServer = process.env.PW_DEV === "1";
// Visual runs never reuse a server on the shared port: a dev server or an
// older preview there would be compared as if it were this build.
const port = includeVisualProjects ? 4175 : 4173;
const baseURL = `http://127.0.0.1:${port}`;

const desktopViewport = { width: 1440, height: 1000 };
const SNAPSHOT_PATH =
  "{testDir}/visual/__snapshots__/{testFileName}/{arg}-{projectName}{ext}";
const visualProjects: Project[] = [
  {
    name: "visual-chromium",
    testMatch: [
      "**/visual/canvas.spec.ts",
      "**/visual/overview.spec.ts",
      "**/visual/pages.spec.ts",
      "**/visual/interactions.spec.ts",
    ],
    workers: 1,
    use: { ...devices["Desktop Chrome"], viewport: desktopViewport },
  },
  {
    name: "visual-phone",
    testMatch: "**/visual/phone.spec.ts",
    workers: 1,
    use: { ...devices["Pixel 7"] },
  },
  {
    name: "visual-lamp",
    testMatch: "**/visual/lamp.spec.ts",
    workers: 1,
    use: {
      ...devices["Desktop Chrome"],
      channel: "chromium",
      viewport: desktopViewport,
      launchOptions: { args: ["--enable-unsafe-webgpu"] },
    },
    // The GPU's own output varies by up to ~10k pixels at 0.01 between
    // runs of one build; Playwright's default holds steady.
    expect: {
      toHaveScreenshot: { pathTemplate: SNAPSHOT_PATH, threshold: 0.2 },
      // A project's expect replaces the top-level one, so repeat it.
      toMatchAriaSnapshot: { pathTemplate: SNAPSHOT_PATH },
    },
  },
];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    // One line per visual state: unchanged, changed (with diff images),
    // missing or errored. Also test-results/visual-summary.{md,json}.
    ...(includeVisualProjects
      ? [["./e2e/visual/summary-reporter.ts"] as [string]]
      : []),
  ],
  expect: {
    toHaveScreenshot: {
      pathTemplate: SNAPSHOT_PATH,
      // Same machine, same browser: a 0.01 colour distance catches a 3/255
      // shift of the desk background (0.2, Playwright's default, missed it)
      // and held across repeated runs of every DOM state.
      threshold: 0.01,
    },
    toMatchAriaSnapshot: { pathTemplate: SNAPSHOT_PATH },
  },
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: visualTestMatch,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 1000 },
      },
    },
    {
      name: "touch",
      testIgnore: visualTestMatch,
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "webkit-desktop",
      testIgnore: visualTestMatch,
      use: {
        ...devices["Desktop Safari"],
        viewport: { width: 1440, height: 1000 },
      },
    },
    {
      name: "webkit-iphone",
      testIgnore: visualTestMatch,
      use: { ...devices["iPhone 13"] },
    },
    {
      name: "firefox-desktop",
      testIgnore: visualTestMatch,
      use: {
        ...devices["Desktop Firefox"],
        viewport: { width: 1440, height: 1000 },
      },
    },
    ...(includeVisualProjects ? visualProjects : []),
  ],
  webServer: {
    command: useDevServer
      ? `pnpm dev --host 127.0.0.1 --port ${port} --strictPort`
      : `pnpm preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    // `PW_FRESH_SERVER=1` (pnpm verify) refuses a server already on the port.
    reuseExistingServer: !(
      process.env.PW_FRESH_SERVER ||
      useDevServer ||
      includeVisualProjects
    ),
  },
});
