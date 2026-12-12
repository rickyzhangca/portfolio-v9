import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";
import {
  getBuildFingerprint,
  getBuildRevision,
  hasTrackedWorktreeChanges,
} from "./performance-report-build";
import {
  describeEnvironment,
  describeInstrumentation,
  readPerformanceAttachments,
  validateTestRuns,
  writeReportFiles,
} from "./performance-report-parts";
import { renderHumanSummary } from "./performance-render";
import type { TestRunRecord } from "./performance-report-types";
import { summarizeScenarios } from "./performance-scenarios";
import type { PerformanceSample } from "./performance-support";

export default class PerformanceReporter implements Reporter {
  private repetitions = 1;
  private expectedTestRunCount = 0;
  private startedAt = new Date().toISOString();
  private buildRevision = "unavailable";
  private buildFingerprintSource = "unavailable";
  private sourceCheckoutRevision = "unavailable";
  private buildKind = "unknown";
  private trackedWorktreeChangesPresent = false;
  private readonly testRuns: TestRunRecord[] = [];
  private readonly samples: PerformanceSample[] = [];
  private readonly attachmentParseFailures: string[] = [];
  private readonly validationErrors: string[] = [];

  onBegin(_config: FullConfig, suite: Suite): void {
    this.repetitions = Number(process.env.PERF_REPETITIONS ?? "3");
    this.expectedTestRunCount = suite.allTests().length;
    this.startedAt = new Date().toISOString();
    this.sourceCheckoutRevision = getBuildRevision();
    this.buildKind =
      process.env.PERF_USE_EXISTING_DIST === "1"
        ? "prebuilt dist used; relation to source checkout is unverified"
        : "fresh production build requested by the performance config";
    this.trackedWorktreeChangesPresent = hasTrackedWorktreeChanges();
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const { attachmentParseErrors, testSamples } =
      readPerformanceAttachments(result);
    const expectedSampleAnnotations = test.annotations.filter(
      (annotation) => annotation.type === "performance-sample-count"
    );
    const expectedSampleCountText =
      expectedSampleAnnotations.at(-1)?.description;
    const expectedSampleCount =
      expectedSampleCountText === undefined
        ? null
        : Number(expectedSampleCountText);
    if (
      expectedSampleCount === null ||
      !Number.isSafeInteger(expectedSampleCount) ||
      expectedSampleCount < 1
    ) {
      this.validationErrors.push(
        `${test.title}: missing or invalid performance-sample-count annotation`
      );
    }
    for (const error of attachmentParseErrors) {
      this.attachmentParseFailures.push(`${test.title}: ${error}`);
    }

    this.samples.push(...testSamples);
    this.testRuns.push({
      title: test.title,
      project: test.parent.project()?.name ?? "unknown",
      repetition: test.repeatEachIndex + 1,
      status:
        result.status === "passed" && attachmentParseErrors.length > 0
          ? "failed"
          : result.status,
      expectedStatus: test.expectedStatus,
      durationMs: result.duration,
      errors: [
        ...result.errors.map(
          (error) => error.message ?? error.stack ?? "Unknown test error"
        ),
        ...attachmentParseErrors,
      ],
      sampleCount: testSamples.length,
      expectedSampleCount:
        expectedSampleCount !== null &&
        Number.isSafeInteger(expectedSampleCount) &&
        expectedSampleCount >= 1
          ? expectedSampleCount
          : null,
    });
  }

  onEnd(
    result: FullResult
  ): Promise<{ status?: FullResult["status"] } | undefined> {
    if (process.argv.includes("--list")) {
      return Promise.resolve(undefined);
    }
    validateTestRuns(
      this.testRuns,
      this.expectedTestRunCount,
      this.validationErrors
    );

    const expectedSampleCount = this.testRuns.reduce(
      (total, testRun) => total + (testRun.expectedSampleCount ?? 0),
      0
    );
    const buildFingerprint = getBuildFingerprint();
    if (buildFingerprint.value === "unavailable") {
      this.validationErrors.push(
        `Build fingerprint unavailable: ${buildFingerprint.source}`
      );
    }
    const successfulRuns = this.testRuns.filter(
      (testRun) => testRun.status === "passed"
    ).length;
    const passed =
      result.status === "passed" &&
      expectedSampleCount > 0 &&
      this.testRuns.length === this.expectedTestRunCount &&
      successfulRuns === this.expectedTestRunCount &&
      this.samples.length === expectedSampleCount &&
      this.attachmentParseFailures.length === 0 &&
      this.validationErrors.length === 0;
    this.buildRevision = buildFingerprint.value;
    this.buildFingerprintSource = buildFingerprint.source;
    const { buildRevision, trackedWorktreeChangesPresent } = this;
    const scenarios = summarizeScenarios(this.samples);
    const environment = describeEnvironment(this.samples);
    const report = {
      schemaVersion: 1,
      reportKind: "lab-only-interaction-performance",
      status: passed ? "passed" : "failed-or-incomplete",
      startedAt: this.startedAt,
      generatedAt: new Date().toISOString(),
      buildRevision,
      buildFingerprint: {
        algorithm: "SHA-256",
        value: buildRevision,
        source: this.buildFingerprintSource,
      },
      sourceCheckoutRevision: this.sourceCheckoutRevision,
      buildKind: this.buildKind,
      trackedWorktreeChangesPresent,
      repetitions: this.repetitions,
      testRunCount: this.testRuns.length,
      expectedTestRunCount: this.expectedTestRunCount,
      sampleCount: this.samples.length,
      expectedSampleCount,
      attachmentParseFailureCount: this.attachmentParseFailures.length,
      attachmentParseFailures: this.attachmentParseFailures,
      validationErrors: this.validationErrors,
      environment,
      contentSeed: process.env.PERF_SEED ?? "portfolio-perf-2026",
      contentSeedMethod:
        "Playwright addInitScript seeds Math.random before application modules; this fixes the production Swag shuffle without changing production code.",
      instrumentation: describeInstrumentation(environment.cpuThrottleRate),
      testRuns: this.testRuns,
      samples: this.samples,
      scenarioSummaries: scenarios,
    };

    const summaryText = renderHumanSummary({
      status: report.status,
      buildRevision,
      buildFingerprintSource: this.buildFingerprintSource,
      sourceCheckoutRevision: this.sourceCheckoutRevision,
      buildKind: this.buildKind,
      trackedWorktreeChangesPresent,
      repetitions: this.repetitions,
      testRunCount: this.testRuns.length,
      expectedTestRunCount: this.expectedTestRunCount,
      sampleCount: this.samples.length,
      expectedSampleCount,
      attachmentParseFailureCount: this.attachmentParseFailures.length,
      validationErrors: this.validationErrors,
      environment,
      scenarios,
    });
    const { jsonPath, textPath } = writeReportFiles(report, summaryText);

    process.stdout.write(
      `\n${summaryText}\nJSON report: ${jsonPath}\nText summary: ${textPath}\n`
    );
    return Promise.resolve(passed ? undefined : { status: "failed" });
  }
}
