// Runs every check a change should pass before it is called done, keeps going
// past failures, and ends with one table:
//
//   pnpm verify                  format, lint, unit tests, build, Chromium
//                                desktop + touch browser specs, visual check
//   pnpm verify --all-browsers   browser specs on WebKit and Firefox too
//   pnpm verify --skip-browser   leave out the browser specs (~8 minutes)
//   pnpm verify --skip-visual    leave out the visual check (~4 minutes)
//
// The visual check compares every state with the shots committed in
// e2e/visual/__snapshots__ (`pnpm visual:update` retakes the changed ones).
// Behavioural specs never reuse a server already on their port, so a stale
// preview or dev server cannot stand in for this build.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const args = new Set(process.argv.slice(2));
const browserProjects = args.has("--all-browsers")
  ? ["desktop", "touch", "webkit-desktop", "webkit-iphone", "firefox-desktop"]
  : ["desktop", "touch"];

const step = (name, command, commandArgs, options = {}) => ({
  command,
  commandArgs,
  env: options.env ?? {},
  name,
  precondition: options.precondition ?? (() => null),
});

const steps = [
  step("format", "pnpm", ["format"]),
  step("lint", "pnpm", ["lint"]),
  step("unit tests", "pnpm", ["test"]),
  step("build", "pnpm", ["build"]),
  step("bundle budgets", "pnpm", ["check:bundle"]),
];
if (!args.has("--skip-browser")) {
  steps.push(
    step(
      "browser specs",
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        // Parallel browsers drop animation frames, and the specs that sample
        // mid-motion then fail at random (even at two workers).
        "--workers=1",
        ...browserProjects.map((project) => `--project=${project}`),
      ],
      { env: { PW_FRESH_SERVER: "1" } }
    )
  );
}
// Last: every Playwright run clears test-results/, where the diffs land.
if (!args.has("--skip-visual")) {
  steps.push(
    step(
      "visual check",
      "pnpm",
      ["exec", "playwright", "test", "--project=visual-*"],
      {
        env: { PW_VISUAL: "1" },
      }
    )
  );
}

const results = [];
for (const { name, command, commandArgs, env, precondition } of steps) {
  const skipped = precondition();
  if (skipped) {
    results.push([name, "SKIPPED", skipped]);
    continue;
  }
  console.log(`\n▶ ${name}: ${command} ${commandArgs.join(" ")}`);
  const started = Date.now();
  const { status } = spawnSync(command, commandArgs, {
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  results.push([name, status === 0 ? "PASS" : "FAIL", `${seconds}s`]);
  if (name === "build" && status !== 0) {
    results.push(["(later steps)", "SKIPPED", "they need a build"]);
    break;
  }
}

console.log("\nverify summary");
for (const [name, outcome, detail] of results) {
  console.log(`  ${outcome.padEnd(8)} ${name.padEnd(14)} ${detail}`);
}
if (existsSync("test-results/visual-summary.md")) {
  console.log("\nVisual details: test-results/visual-summary.md");
}
process.exit(results.some(([, outcome]) => outcome === "FAIL") ? 1 : 0);
