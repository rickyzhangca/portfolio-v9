import { spawn } from "node:child_process";
import type { Page } from "@playwright/test";

export const PORT = Number(process.env.BENCH_PORT ?? 4176);
export const WIDTH = Number(process.env.BENCH_WIDTH ?? 1440);
export const HEIGHT = Number(process.env.BENCH_HEIGHT ?? 900);
export const DPR = Number(process.env.BENCH_DPR ?? 2);
export const ORIGIN = `http://127.0.0.1:${PORT}`;

export const args = process.argv.slice(2);
export const flagValue = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
export const saveBaselineDir = flagValue("--save-baseline");
export const compareDir = flagValue("--compare");

export interface FrameSample {
  dtMs: number;
  passes: number;
  submits: number;
}

export interface BenchWindow extends Window {
  __gpuStats?: { passes: number; submits: number };
}

export const percentile = (values: readonly number[], p: number) => {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.floor((p / 100) * (sorted.length - 1))
  );
  return sorted[idx] ?? 0;
};

export const summarize = (name: string, samples: readonly FrameSample[]) => {
  const dts = samples.map((s) => s.dtMs);
  const medianMs = percentile(dts, 50);
  const p95Ms = percentile(dts, 95);
  const meanMs = dts.reduce((acc, v) => acc + v, 0) / Math.max(dts.length, 1);
  const avgSubmits =
    samples.reduce((acc, s) => acc + s.submits, 0) /
    Math.max(samples.length, 1);
  const avgPasses =
    samples.reduce((acc, s) => acc + s.passes, 0) / Math.max(samples.length, 1);
  const fps = medianMs > 0 ? 1000 / medianMs : 0;
  console.log(
    `${name.padEnd(28)} median=${medianMs.toFixed(2)}ms  p95=${p95Ms.toFixed(2)}ms  mean=${meanMs.toFixed(2)}ms  (~${fps.toFixed(0)} fps)  submits/f=${avgSubmits.toFixed(2)}  passes/f=${avgPasses.toFixed(1)}`
  );
  return { avgPasses, avgSubmits, fps, meanMs, medianMs, name, p95Ms };
};

export type BenchSummary = ReturnType<typeof summarize>;

export const waitForServer = async (
  url: string,
  timeoutMs = 15_000
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  const poll = async (): Promise<void> => {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Server still starting.
    }
    if (Date.now() >= deadline) {
      throw new Error(`Preview server did not start at ${url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    return poll();
  };
  await poll();
};

export const startPreview = () => {
  const child = spawn(
    "pnpm",
    [
      "preview",
      "--outDir",
      "dist/client",
      "--host",
      "127.0.0.1",
      "--port",
      String(PORT),
      "--strictPort",
    ],
    { stdio: "ignore" }
  );
  return child;
};

export const measureUncappedFrames = (
  page: Page,
  frames: number,
  driveExpr: string
) =>
  page.evaluate(
    ({ count, drive }) =>
      new Promise<FrameSample[]>((resolve) => {
        const win = window as BenchWindow;
        const stats = win.__gpuStats ?? { passes: 0, submits: 0 };
        const stepFn = new Function("i", "n", drive) as (
          i: number,
          n: number
        ) => void;
        const samples: FrameSample[] = [];
        let i = 0;
        let prev = performance.now();

        const next = () => {
          stats.submits = 0;
          stats.passes = 0;
          stepFn(i, count);
          requestAnimationFrame((now) => {
            if (i >= 10) {
              samples.push({
                dtMs: now - prev,
                passes: stats.passes,
                submits: stats.submits,
              });
            }
            prev = now;
            i += 1;
            if (i < count) {
              next();
            } else {
              resolve(samples);
            }
          });
        };
        next();
      }),
    { count: frames + 10, drive: driveExpr }
  );

export const computePsnr = (page: Page, refPng: Buffer, curPng: Buffer) =>
  page.evaluate(
    async ({ a, b }) => {
      const decode = async (b64: string) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          bytes[i] = bin.charCodeAt(i);
        }
        const bmp = await createImageBitmap(
          new Blob([bytes], { type: "image/png" })
        );
        const { height, width } = bmp;
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("No 2D context for PSNR");
        }
        ctx.drawImage(bmp, 0, 0);
        const { data } = ctx.getImageData(0, 0, width, height);
        bmp.close();
        return { data, height, width };
      };
      const imgA = await decode(a);
      const imgB = await decode(b);
      if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
        return { maxDiff: 255, psnrDb: 0 };
      }
      let mse = 0;
      let maxDiff = 0;
      const pixels = imgA.width * imgA.height;
      for (let i = 0; i < pixels; i += 1) {
        const base = i * 4;
        for (let ch = 0; ch < 3; ch += 1) {
          const diff = Math.abs(
            (imgA.data[base + ch] ?? 0) - (imgB.data[base + ch] ?? 0)
          );
          if (diff > maxDiff) {
            maxDiff = diff;
          }
          mse += diff * diff;
        }
      }
      mse /= pixels * 3;
      const psnrDb =
        mse === 0
          ? 99
          : Math.round(10 * Math.log10((255 * 255) / mse) * 100) / 100;
      return { maxDiff, psnrDb };
    },
    { a: refPng.toString("base64"), b: curPng.toString("base64") }
  );
