import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release, totalmem } from "node:os";
import { resolve } from "node:path";
import type { TestResult } from "@playwright/test/reporter";
import type { TestRunRecord } from "./performance-report-types";
import type { PerformanceSample } from "./performance-support";
import { getPlaywrightVersion } from "./performance-report-build";

export const readPerformanceAttachments = (result: TestResult) => {
  const testSamples: PerformanceSample[] = [];
  const attachmentParseErrors: string[] = [];
  for (const attachment of result.attachments) {
    if (
      !(
        attachment.name.startsWith("performance-") &&
        attachment.name.endsWith(".json")
      )
    ) {
      continue;
    }

    try {
      let body = "";
      if (attachment.body) {
        body = attachment.body.toString();
      } else if (attachment.path) {
        body = readFileSync(attachment.path, "utf8");
      }
      if (body) {
        testSamples.push(JSON.parse(body) as PerformanceSample);
      } else {
        attachmentParseErrors.push(
          `${attachment.name}: attachment had no readable body`
        );
      }
    } catch (error) {
      attachmentParseErrors.push(
        `${attachment.name}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  return { attachmentParseErrors, testSamples };
};

export const describeEnvironment = (samples: PerformanceSample[]) => {
  const browserVersions = [
    ...new Set(samples.map((sample) => sample.browser.version)),
  ];
  const browsers = [
    ...new Set(
      samples.map(
        (sample) => `${sample.browser.engine} ${sample.browser.version}`
      )
    ),
  ];
  const throttleRates = [
    ...new Set(
      samples
        .map((sample) => sample.cpuThrottleRate)
        .filter((rate): rate is number => rate !== null)
    ),
  ];
  const cpuThrottleRate = throttleRates[0] ?? null;
  const cpuModel = cpus()[0]?.model ?? "unknown";
  const environment = {
    platform: process.platform,
    architecture: process.arch,
    osRelease: release(),
    nodeVersion: process.version,
    playwrightVersion: getPlaywrightVersion(),
    cpuModel,
    logicalCpuCount: cpus().length,
    totalMemoryBytes: totalmem(),
    browsers,
    browserVersions,
    cpuThrottleRate,
  };
  return environment;
};

export const describeInstrumentation = (cpuThrottleRate: number | null) => ({
  animations:
    "Production animations remain enabled; no reduced-motion override is applied.",
  raf: "Bounded requestAnimationFrame callback interval samples; not actual display FPS.",
  timings:
    "performance.now() elapsed to each recorded first-feedback/content-ready signal; lab-only values, not field INP or real-user latency.",
  longAnimationFrames:
    "Feature-detected PerformanceObserver with bounded entries, captured script attribution fields, and observer/RAF cleanup at phase end.",
  dom: "DOM element/image/video counts sampled every 250ms with a 256-sample per-phase cap.",
  heap: "Chromium CDP Runtime.getHeapUsage samples every 250ms with a 1000-sample cap; short-run trend only, not a leak detector.",
  network:
    "Playwright request/response events plus PerformanceResourceTiming entries captured per phase; response Content-Length and transferSize/encodedBodySize/decodedBodySize reported separately without reading bodies.",
  fixtures:
    "Exact Google Fonts CSS/font and Umami analytics origins are blocked with CDP Network.setBlockedURLs; Playwright routing is not used and Chromium HTTP cache remains enabled. Browser fallback fonts reduce typography/layout realism.",
  cache:
    "Chromium HTTP cache is explicitly enabled with CDP Network.setCacheDisabled(false). Warm video revisit follows an asserted offscreen unload; Resource Timing bytes are reported as cache evidence without assuming a timing threshold.",
  cpuThrottle:
    cpuThrottleRate === null
      ? "Not applied."
      : `${cpuThrottleRate}x CDP CPU throttle; CPU-only scheduling simulation, not a real-device profile.`,
  thresholds:
    "No hard performance timing thresholds are used; interaction behavior assertions gate sample attachment.",
});

export const writeReportFiles = (report: unknown, summaryText: string) => {
  const outputDirectory = resolve(process.cwd(), "perf/results");
  mkdirSync(outputDirectory, { recursive: true });
  const timestamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replaceAll(".", "-");
  const jsonPath = resolve(outputDirectory, `report-${timestamp}.json`);
  const latestJsonPath = resolve(outputDirectory, "latest.json");
  const textPath = resolve(outputDirectory, `summary-${timestamp}.txt`);
  const latestTextPath = resolve(outputDirectory, "latest.txt");

  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(latestJsonPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(textPath, summaryText);
  writeFileSync(latestTextPath, summaryText);
  return { jsonPath, textPath };
};

export const validateTestRuns = (
  testRuns: TestRunRecord[],
  expectedTestRunCount: number,
  validationErrors: string[]
) => {
  if (testRuns.length !== expectedTestRunCount) {
    validationErrors.push(
      `Observed ${testRuns.length} test runs; expected ${expectedTestRunCount}`
    );
  }
  for (const testRun of testRuns) {
    if (
      testRun.expectedSampleCount !== null &&
      testRun.sampleCount !== testRun.expectedSampleCount
    ) {
      validationErrors.push(
        `${testRun.title} (repetition ${testRun.repetition}): captured ${testRun.sampleCount} phase samples; expected ${testRun.expectedSampleCount}`
      );
    }
  }
};
