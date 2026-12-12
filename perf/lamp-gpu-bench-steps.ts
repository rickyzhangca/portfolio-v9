import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import {
  type BenchWindow,
  compareDir,
  computePsnr,
  HEIGHT,
  ORIGIN,
  saveBaselineDir,
  WIDTH,
} from "./lamp-gpu-bench-support.ts";

export const installGpuStats = async (page: Page) => {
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
};

export const checkPsnr = async (page: Page) => {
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
      // Imports are not narrowed inside the callback below.
      const referenceDir = compareDir;
      console.log(`\nPSNR comparison against ${compareDir}:`);
      const comparisons = await Promise.all(
        shots.map(async ([file, buf]) => {
          const ref = readFileSync(path.join(referenceDir, file));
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
};
