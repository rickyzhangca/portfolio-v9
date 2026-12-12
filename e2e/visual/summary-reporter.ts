import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type {
  FullConfig,
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";
import {
  describeResult,
  formatState,
  type Outcome,
  type StateSummary,
  snapshotTimes,
} from "./summary-format";

const VISUAL_PROJECT = /^visual-/u;

/**
 * Summarises a visual run as one line per state, for people and agents
 * checking whether a change moved anything. Written to
 * `test-results/visual-summary.{md,json}` and printed at the end.
 *
 * - `unchanged`: pixels and accessibility tree match the reference.
 * - `changed`: a screenshot or tree differs; the diff images are listed.
 * - `missing`: no reference yet (run `pnpm visual:update`).
 * - `error`: the state could not be reached (a selector, a timeout): this
 *   is a broken spec or a behavioural change, not a pixel difference.
 */

export default class VisualSummaryReporter implements Reporter {
  private readonly states = new Map<string, StateSummary>();
  private outputDir = "test-results";
  private snapshotDir = "";
  private before = new Map<string, number>();

  onBegin(config: FullConfig) {
    this.outputDir = config.projects[0]?.outputDir ?? this.outputDir;
    // An update run passes every state it rewrites, so what it wrote is
    // read from the files themselves.
    this.snapshotDir = join(config.rootDir, "visual", "__snapshots__");
    this.before = snapshotTimes(this.snapshotDir);
  }

  /** The shots this run wrote or rewrote, relative to the snapshot folder. */
  private written() {
    return [...snapshotTimes(this.snapshotDir)]
      .filter(([path, time]) => this.before.get(path) !== time)
      .map(([path]) => relative(this.snapshotDir, path))
      .sort();
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const project = test.parent.project()?.name ?? "";
    if (!VISUAL_PROJECT.test(project)) {
      return;
    }
    // Keyed by test, so a retry replaces the earlier attempt.
    this.states.set(test.id, describeResult(test, result));
  }

  onEnd(result: FullResult) {
    const states = [...this.states.values()];
    if (states.length === 0) {
      return;
    }
    const count = (outcome: Outcome) =>
      states.filter((state) => state.outcome === outcome).length;
    const different = states.filter((state) => state.outcome !== "unchanged");
    const headline =
      different.length === 0
        ? `Visual check: all ${states.length} states unchanged.`
        : `Visual check: ${count("changed")} changed, ${count("missing")} missing, ${count("error")} errored, ${count("unchanged")} unchanged (of ${states.length}).`;
    const body = different.map(formatState).join("\n");
    let hint = "";
    if (count("missing") > 0) {
      hint =
        "\nNo shot for some states yet: take them with `pnpm visual:update`.";
    } else if (different.length > 0) {
      hint =
        "\nOpen the diffs above, or `pnpm visual:report` for side-by-side views.";
    }
    const written = this.written();
    const updates =
      written.length > 0
        ? `\nRetook ${written.length} file${written.length === 1 ? "" : "s"} in e2e/visual/__snapshots__ (review them in the diff before committing):\n${written.map((path) => `  ${path}`).join("\n")}`
        : "";
    const text = [headline, body, hint, updates].filter(Boolean).join("\n");

    mkdirSync(this.outputDir, { recursive: true });
    writeFileSync(join(this.outputDir, "visual-summary.md"), `${text}\n`);
    writeFileSync(
      join(this.outputDir, "visual-summary.json"),
      `${JSON.stringify({ status: result.status, states, written }, null, 2)}\n`
    );
    process.stdout.write(`\n${text}\n`);
  }

  printsToStdio() {
    return false;
  }
}
