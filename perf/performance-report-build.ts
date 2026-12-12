import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const getBuildRevision = (): string => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unavailable";
  }
};

export const getBuildFingerprint = (): {
  value: string;
  source: string;
} => {
  const manifestPath = resolve(
    process.cwd(),
    "dist/client/.vite/manifest.json"
  );
  if (!existsSync(manifestPath)) {
    return {
      value: "unavailable",
      source: "dist/client/.vite/manifest.json was not present",
    };
  }
  try {
    const digest = createHash("sha256")
      .update(readFileSync(manifestPath))
      .digest("hex");
    return {
      value: `vite-manifest-sha256:${digest}`,
      source: "dist/client/.vite/manifest.json",
    };
  } catch (error) {
    return {
      value: "unavailable",
      source: error instanceof Error ? error.message : String(error),
    };
  }
};

export const hasTrackedWorktreeChanges = (): boolean => {
  try {
    execFileSync("git", ["diff", "--quiet"], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    execFileSync("git", ["diff", "--cached", "--quiet"], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    return false;
  } catch {
    return true;
  }
};

export const getPlaywrightVersion = (): string => {
  try {
    const packagePath = resolve(
      process.cwd(),
      "node_modules/@playwright/test/package.json"
    );
    const packageInfo = JSON.parse(readFileSync(packagePath, "utf8")) as {
      version?: string;
    };
    return packageInfo.version ?? "unknown";
  } catch {
    return "unknown";
  }
};
