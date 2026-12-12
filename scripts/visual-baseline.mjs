// Takes local reference shots for `pnpm visual:check`.
//
//   pnpm visual:baseline              reference = the working tree as it is now
//   pnpm visual:baseline HEAD         reference = a commit (any ref git resolves)
//   pnpm visual:baseline --no-verify  skip the stability rerun
//   pnpm visual:baseline -- --grep laptop   extra Playwright arguments
//
// Before changing code, capture the current state (uncommitted work included),
// change things, then `pnpm visual:check`. A ref is built in a temporary git
// worktree and served to the current specs, so new states can be added before
// they are captured. Its build replaces ./dist, because React Router's preview
// always serves its own build directory (`vite preview --outDir` is ignored);
// `pnpm visual:check` rebuilds the working tree before comparing.
//
// After capturing, the same build is compared against the fresh shots once:
// a state that differs between two runs of identical code is unstable, and a
// reference built on it would report changes that never happened.
//
// Shots land in the ignored e2e/visual/.local/ and only describe this machine.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const argv = process.argv.slice(2);
const separator = argv.indexOf("--");
const own = separator === -1 ? argv : argv.slice(0, separator);
const playwrightArgs = separator === -1 ? [] : argv.slice(separator + 1);
const verify = !own.includes("--no-verify");
const ref = own.find((arg) => !arg.startsWith("--"));

const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });
const playwright = (extra) =>
  spawnSync(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      "--project=visual-*",
      ...extra,
      ...playwrightArgs,
    ],
    { env: { ...process.env, PW_VISUAL: "local" }, stdio: "inherit" }
  ).status ?? 1;

const buildReference = () => {
  if (!ref) {
    console.log("Building the working tree as the reference");
    run("pnpm", ["build"]);
    return () => undefined;
  }
  const sha = execFileSync(
    "git",
    ["rev-parse", "--verify", `${ref}^{commit}`],
    { encoding: "utf8" }
  ).trim();
  const worktree = join(mkdtempSync(join(tmpdir(), "visual-ref-")), "ref");
  console.log(`Building reference ${ref} (${sha.slice(0, 7)}) in ${worktree}`);
  run("git", ["worktree", "add", "--detach", worktree, sha]);
  const cleanup = () => run("git", ["worktree", "remove", "--force", worktree]);
  try {
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
      cwd: worktree,
    });
    run("pnpm", ["build"], { cwd: worktree });
    rmSync("dist", { force: true, recursive: true });
    cpSync(join(worktree, "dist"), "dist", { recursive: true });
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup;
};

const cleanup = buildReference();
let status = 0;
try {
  rmSync("e2e/visual/.local", { force: true, recursive: true });
  status = playwright(["--update-snapshots=all"]);
  if (status !== 0) {
    console.error(
      "\nCapturing failed: some states could not be reached. Fix the specs (or the code) and capture again."
    );
  } else if (verify) {
    console.log("\nChecking that every state is stable on the same build…");
    status = playwright([]);
    if (status !== 0) {
      console.error(
        "\nUnstable reference: the states above differ between two runs of the same build. Fix their waits before trusting `pnpm visual:check`."
      );
    }
  }
} finally {
  cleanup();
}
if (status === 0) {
  console.log(
    `\nReference shots of ${ref ?? "the working tree"} saved. After changing code: pnpm visual:check`
  );
}
process.exit(status);
