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
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import {
  type BenchSummary,
  DPR,
  HEIGHT,
  measureUncappedFrames,
  ORIGIN,
  startPreview,
  summarize,
  WIDTH,
  waitForServer,
} from "./lamp-gpu-bench-support.ts";
import { checkPsnr, installGpuStats } from "./lamp-gpu-bench-steps.ts";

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

    await installGpuStats(page);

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

    // 2. ID-1 display hover glow (lamp static; the glow redraws the unit only)
    const id1Box = await page.evaluate(() => {
      const root = document.querySelector("[data-id1]");
      if (!root) {
        return null;
      }
      const r = root.getBoundingClientRect();
      return { height: r.height, width: r.width, x: r.x, y: r.y };
    });
    let id1Summary: BenchSummary | null = null;
    if (id1Box) {
      // Settle lamp directly over the unit first.
      await page.mouse.move(
        id1Box.x + id1Box.width * 0.35,
        id1Box.y + id1Box.height * 0.5
      );
      await page.waitForTimeout(450);
      const id1Samples = await measureUncappedFrames(
        page,
        60,
        // React derives enter and leave from pointerover and pointerout.
        `const screen = document.querySelector('[data-id1-part="screen"]');
         if (screen && i % 10 === 0) {
           const type = i % 20 === 0 ? "pointerover" : "pointerout";
           screen.dispatchEvent(new PointerEvent(type, { bubbles: true }));
         }`
      );
      id1Summary = summarize("2. ID-1 display glow toggle", id1Samples);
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

    await checkPsnr(page);

    const outDir = path.resolve("perf/results");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(
      path.join(outDir, "lamp-gpu-latest.json"),
      JSON.stringify(
        {
          dpr: DPR,
          height: HEIGHT,
          results: [sweepSummary, id1Summary, dragSummary].filter(Boolean),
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
