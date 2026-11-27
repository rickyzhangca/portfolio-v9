/**
 * Uncapped WebGPU desk-lamp benchmark & offscreen PSNR quality check.
 *
 * Launches Chromium with `--disable-frame-rate-limit --disable-gpu-vsync` so
 * the GPU runs back-to-back frames at full clock instead of downclocking under
 * a 60Hz cap (where halving pass work barely moves pass timings).
 *
 * Usage:
 *   pnpm build && pnpm test:perf:lamp
 *   BENCH_WIDTH=2560 BENCH_HEIGHT=1440 pnpm test:perf:lamp
 *   pnpm test:perf:lamp -- --save-baseline perf/results/lamp-baseline
 *   pnpm test:perf:lamp -- --compare perf/results/lamp-baseline
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";

const PORT = Number(process.env.BENCH_PORT ?? 4176);
const WIDTH = Number(process.env.BENCH_WIDTH ?? 1440);
const HEIGHT = Number(process.env.BENCH_HEIGHT ?? 900);
const DPR = Number(process.env.BENCH_DPR ?? 2);
const ORIGIN = `http://127.0.0.1:${PORT}`;

const args = process.argv.slice(2);
const flagValue = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const saveBaselineDir = flagValue("--save-baseline");
const compareDir = flagValue("--compare");

interface FrameSample {
  dtMs: number;
  passes: number;
  submits: number;
}

interface BenchWindow extends Window {
  __gpuStats?: { passes: number; submits: number };
}

const percentile = (values: readonly number[], p: number) => {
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

const summarize = (name: string, samples: readonly FrameSample[]) => {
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

type BenchSummary = ReturnType<typeof summarize>;

const waitForServer = async (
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

const startPreview = () => {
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

const measureUncappedFrames = (page: Page, frames: number, driveExpr: string) =>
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

const computePsnr = (page: Page, refPng: Buffer, curPng: Buffer) =>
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

const server = startPreview();
try {
  await waitForServer(ORIGIN);
  const browser = await chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--use-angle=metal",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--disable-frame-rate-limit",
      "--disable-gpu-vsync",
    ],
    headless: true,
  });
  try {
    const page = await browser.newPage({
      deviceScaleFactor: DPR,
      viewport: { height: HEIGHT, width: WIDTH },
    });

    // Lightweight test-only instrumentation on WebGPU submit & render pass counts.
    await page.addInitScript(() => {
      const win = window as BenchWindow;
      const stats = { passes: 0, submits: 0 };
      win.__gpuStats = stats;
      if (typeof GPUQueue !== "undefined") {
        const origSubmit = GPUQueue.prototype.submit;
        GPUQueue.prototype.submit = function (commandBuffers) {
          stats.submits += 1;
          return origSubmit.call(this, commandBuffers);
        };
      }
      if (typeof GPUCommandEncoder !== "undefined") {
        const origBegin = GPUCommandEncoder.prototype.beginRenderPass;
        GPUCommandEncoder.prototype.beginRenderPass = function (descriptor) {
          stats.passes += 1;
          return origBegin.call(this, descriptor);
        };
      }
    });

    await page.goto(`${ORIGIN}/?lamp=force`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2600);

    console.log(
      `\nUncapped WebGPU Desk Lamp Benchmark (${WIDTH}x${HEIGHT} @ ${DPR}x)\n${"=".repeat(86)}`
    );

    // 1. Continuous lamp sweep across the resting desk
    const sweepSamples = await measureUncappedFrames(
      page,
      100,
      `const angle = (i / n) * Math.PI * 4;
       const x = ${WIDTH * 0.5} + Math.cos(angle) * ${WIDTH * 0.34};
       const y = ${HEIGHT * 0.48} + Math.sin(angle) * ${HEIGHT * 0.32};
       window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y }));`
    );
    const sweepSummary = summarize("1. Lamp sweep (resting)", sweepSamples);

    // 2. Email hover CRT glow (lamp static, verifying external pass cache)
    const emailBox = await page.evaluate(() => {
      const root = document.querySelector('[data-card-item-id="email-item"]');
      if (!root) {
        return null;
      }
      for (const el of root.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width > 80 && r.height > 40) {
          return { height: r.height, width: r.width, x: r.x, y: r.y };
        }
      }
      return null;
    });
    let emailSummary: BenchSummary | null = null;
    if (emailBox) {
      // Settle lamp directly over email card first.
      await page.mouse.move(
        emailBox.x + emailBox.width * 0.35,
        emailBox.y + emailBox.height * 0.5
      );
      await page.waitForTimeout(450);
      const emailSamples = await measureUncappedFrames(
        page,
        60,
        `const addr = document.querySelector('[data-email-screen]')?.previousElementSibling;
         if (addr && i % 10 === 0) {
           const type = i % 20 === 0 ? "pointerenter" : "pointerleave";
           addr.dispatchEvent(new PointerEvent(type, { bubbles: true }));
           window.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
         }`
      );
      emailSummary = summarize("2. Email CRT glow toggle", emailSamples);
    }

    // 3. Drag About continuously across the center of the desk (DeskShadowPlane + receivers)
    const aboutBox = await page.evaluate(() => {
      const root = document.querySelector('[data-card-item-id="about-item"]');
      if (!root) {
        return null;
      }
      for (const el of root.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width > 80 && r.height > 80) {
          return { height: r.height, width: r.width, x: r.x, y: r.y };
        }
      }
      return null;
    });
    let dragSummary: BenchSummary | null = null;
    if (aboutBox) {
      const startX = aboutBox.x + aboutBox.width * 0.3;
      const startY = aboutBox.y + aboutBox.height * 0.3;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      const dragSamples = await measureUncappedFrames(
        page,
        80,
        `const t = i / n;
         const x = ${startX} + Math.sin(t * Math.PI * 2) * 320 + 260;
         const y = ${startY} - 140 + Math.cos(t * Math.PI * 2) * 90;
         window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true }));
         window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));`
      );
      await page.mouse.up();
      dragSummary = summarize("3. Card drag + receivers", dragSamples);
    }

    // Optional PSNR baseline save / compare
    if (saveBaselineDir || compareDir) {
      // Seed Math.random before load so shuffled swag & paper curl seeds match across runs.
      await page.addInitScript(() => {
        let seed = 0x12_34_56_78;
        Math.random = () => {
          seed = (seed * 1_664_525 + 1_013_904_223) % 0x1_00_00_00_00;
          return seed / 0x1_00_00_00_00;
        };
      });
      await page.goto(`${ORIGIN}/?lamp=force`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2600);
      await page.mouse.move(WIDTH * 0.45, HEIGHT * 0.42);
      await page.waitForTimeout(450);
      const shots: [string, Buffer][] = [
        ["desk-lit.png", await page.screenshot()],
      ];
      if (saveBaselineDir) {
        mkdirSync(saveBaselineDir, { recursive: true });
        for (const [file, buf] of shots) {
          writeFileSync(path.join(saveBaselineDir, file), buf);
        }
        console.log(`\nSaved PSNR baseline to ${saveBaselineDir}`);
      }
      if (compareDir) {
        console.log(`\nPSNR comparison against ${compareDir}:`);
        const comparisons = await Promise.all(
          shots.map(async ([file, buf]) => {
            const ref = readFileSync(path.join(compareDir, file));
            return { file, ...(await computePsnr(page, ref, buf)) };
          })
        );
        for (const { file, psnrDb, maxDiff } of comparisons) {
          console.log(
            `  ${file.padEnd(20)} PSNR=${psnrDb.toFixed(2)} dB  maxChannelDiff=${maxDiff}`
          );
        }
      }
    }

    const outDir = path.resolve("perf/results");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(
      path.join(outDir, "lamp-gpu-latest.json"),
      JSON.stringify(
        {
          dpr: DPR,
          height: HEIGHT,
          results: [sweepSummary, emailSummary, dragSummary].filter(Boolean),
          timestamp: new Date().toISOString(),
          width: WIDTH,
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
  }
} finally {
  server.kill("SIGTERM");
}
