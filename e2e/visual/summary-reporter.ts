import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import type {
  FullConfig,
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";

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

type Outcome = "unchanged" | "changed" | "missing" | "error";

interface StateSummary {
  aria?: string;
  diffImages: string[];
  error?: string;
  outcome: Outcome;
  pixels?: string;
  project: string;
  title: string;
}

const PIXEL_DIFF =
  /(\d+) pixels \(ratio ([\d.]+) of all image pixels\) are different/u;
const SIZE_DIFF =
  /Expected an image (\d+px by \d+px), received (\d+px by \d+px)/u;
const MISSING = /snapshot doesn't exist|A snapshot doesn't exist/u;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "gu");
const VISUAL_PROJECT = /^visual-/u;
// Changed tree lines ("- …" expected, "+ …" received), not the diff header.
const ARIA_DIFF_LINE = /^[+-] (?!Expected|Received)/u;
// "- <role and name>: /<pattern>/" in the expected tree.
const ARIA_PATTERN_LINE = /^- (.*?: )\/(.*)\/$/u;

const clean = (text: string) => text.replace(ANSI, "");

const matchesPattern = (source: string, text: string) => {
  try {
    return new RegExp(`^${source}$`, "u").test(text);
  } catch {
    return false;
  }
};

/**
 * The tree's changed lines. A reference stores numbers as patterns
 * (`- paragraph: /\d+ min read/`), and the diff prints the matching text
 * beside them (`+ paragraph: 8 min read`) though they agree: drop those pairs.
 */
const changedTreeLines = (message: string) => {
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => ARIA_DIFF_LINE.test(line));
  const changed: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const next = lines[index + 1] ?? "";
    const pattern = line.match(ARIA_PATTERN_LINE);
    if (pattern && next.startsWith("+ ")) {
      const [, prefix, source] = pattern;
      const text = next.slice(2).trim();
      if (
        prefix !== undefined &&
        source !== undefined &&
        text.startsWith(prefix) &&
        matchesPattern(source, text.slice(prefix.length))
      ) {
        index += 1;
        continue;
      }
    }
    changed.push(line);
  }
  return changed;
};

const describeResult = (test: TestCase, result: TestResult): StateSummary => {
  const project = test.parent.project()?.name ?? "";
  const summary: StateSummary = {
    diffImages: result.attachments
      .filter((attachment) => attachment.name.endsWith("-diff.png"))
      .flatMap((attachment) =>
        attachment.path ? [relative(process.cwd(), attachment.path)] : []
      ),
    outcome: "unchanged",
    project,
    title: test.title,
  };
  if (result.status === "passed" || result.status === "skipped") {
    return summary;
  }
  const messages = result.errors.map((error) =>
    clean(error.message ?? error.value ?? "")
  );
  for (const message of messages) {
    const pixels = message.match(PIXEL_DIFF);
    const size = message.match(SIZE_DIFF);
    if (MISSING.test(message)) {
      summary.outcome = "missing";
    } else if (pixels) {
      summary.outcome = "changed";
      // Playwright rounds the ratio up to 0.01, so only the count is useful.
      summary.pixels = `${pixels[1]} px differ`;
    } else if (size) {
      summary.outcome = "changed";
      summary.pixels = `size changed from ${size[1]} to ${size[2]}`;
    } else if (message.includes("toMatchAriaSnapshot")) {
      summary.outcome = summary.outcome === "missing" ? "missing" : "changed";
      summary.aria = changedTreeLines(message).slice(0, 12).join("\n");
    } else if (summary.outcome === "unchanged") {
      summary.outcome = "error";
      summary.error = message.split("\n").slice(0, 3).join(" ").trim();
    }
  }
  if (summary.outcome === "unchanged") {
    summary.outcome = "error";
    summary.error = `status ${result.status}`;
  }
  return summary;
};

const formatState = (state: StateSummary) => {
  const lines = [
    `${state.outcome.toUpperCase().padEnd(9)} [${state.project}] ${state.title}`,
  ];
  if (state.pixels) {
    lines.push(`          pixels: ${state.pixels}`);
  }
  if (state.aria !== undefined) {
    lines.push(
      `          accessibility tree changed${state.aria ? ":" : ""}`,
      ...state.aria
        .split("\n")
        .filter(Boolean)
        .map((line) => `            ${line}`)
    );
  }
  for (const image of state.diffImages) {
    lines.push(`          diff: ${image}`);
  }
  if (state.error) {
    lines.push(`          ${state.error}`);
  }
  return lines.join("\n");
};

/** Every committed shot and its modification time. */
const snapshotTimes = (dir: string) => {
  const times = new Map<string, number>();
  if (!existsSync(dir)) {
    return times;
  }
  for (const name of readdirSync(dir, { recursive: true })) {
    const path = join(dir, String(name));
    const stat = statSync(path);
    if (stat.isFile()) {
      times.set(path, stat.mtimeMs);
    }
  }
  return times;
};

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
