import { defineConfig, devices, type Project } from "@playwright/test";

const visualTestMatch = "**/visual/**/*.spec.ts";
/**
 * `PW_VISUAL=1` checks the committed Linux baselines (CI). `PW_VISUAL=local`
 * compares this machine against its own reference shots in the ignored
 * `e2e/visual/.local/`, taken by `pnpm visual:baseline` from a clean commit,
 * and adds the WebGPU lamp states that hosted runners cannot draw.
 */
const visualMode = process.env.PW_VISUAL;
const isLocalVisual = visualMode === "local";
const includeVisualProjects = visualMode === "1" || isLocalVisual;
const useDevServer = process.env.PW_DEV === "1";
// Local visual runs never reuse a server on the shared port: a dev server or
// an older preview there would be compared as if it were this build.
const port = isLocalVisual ? 4175 : 4173;
const baseURL = `http://127.0.0.1:${port}`;

const desktopViewport = { width: 1440, height: 1000 };
const LOCAL_ARIA_PATH =
  "{testDir}/visual/.local/{testFileName}/{arg}-{projectName}{ext}";
const LOCAL_SCREENSHOT_PATH =
  "{testDir}/visual/.local/{testFileName}/{arg}-{projectName}-{platform}{ext}";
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
  ...(isLocalVisual
    ? [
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
            toHaveScreenshot: {
              pathTemplate: LOCAL_SCREENSHOT_PATH,
              threshold: 0.2,
            },
            // A project's expect replaces the top-level one, so repeat it.
            toMatchAriaSnapshot: { pathTemplate: LOCAL_ARIA_PATH },
          },
        },
      ]
    : []),
];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  failOnFlakyTests: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? "github"
    : [
        ["list"],
        ["html", { open: "never" }],
        // One line per visual state: unchanged, changed (with diff images),
        // missing or errored. Also test-results/visual-summary.{md,json}.
        ...(includeVisualProjects
          ? [["./e2e/visual/summary-reporter.ts"] as [string]]
          : []),
      ],
  ...(isLocalVisual
    ? {
        expect: {
          toHaveScreenshot: {
            pathTemplate: LOCAL_SCREENSHOT_PATH,
            // Same machine, same browser: a 0.01 colour distance catches a
            // 3/255 shift of the desk background (0.2, Playwright's default,
            // missed it) and held across repeated runs of every DOM state.
            threshold: 0.01,
          },
          toMatchAriaSnapshot: {
            pathTemplate: LOCAL_ARIA_PATH,
          },
        },
      }
    : {
        expect: {
          // Accessibility trees do not depend on the platform's rendering, so
          // CI keeps one committed copy per project.
          toMatchAriaSnapshot: {
            pathTemplate:
              "{testDir}/visual/__aria__/{testFileName}/{arg}-{projectName}{ext}",
          },
        },
      }),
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
      process.env.CI ||
      process.env.PW_FRESH_SERVER ||
      useDevServer ||
      isLocalVisual
    ),
  },
});
