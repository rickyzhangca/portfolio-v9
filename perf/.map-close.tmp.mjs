import { chromium } from "@playwright/test";
const dir = process.argv[2];
const N = 10;
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-webgpu"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.addInitScript((N) => {
  localStorage.setItem("color-scheme", JSON.stringify("dark"));
  const realNow = performance.now.bind(performance);
  let slowAt = null, base = 0;
  window.__slow = () => { base = realNow(); slowAt = base; };
  performance.now = () => slowAt === null ? realNow() : base + (realNow() - base) / N;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf(() => cb(performance.now()));
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => st(fn, slowAt === null ? ms : (ms ?? 0) * N, ...a);
}, N);
await page.goto("http://localhost:5173/");
await page.waitForFunction(() => !document.querySelector('[data-entrance]'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(4000);
await page.evaluate(() => document.querySelector('img[alt="Tiny Toronto street map"]').click());
await page.waitForTimeout(5000);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Animation.enable");
await page.evaluate(() => window.__slow());
await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / N });
await page.keyboard.press("Escape");
const t0 = Date.now();
let i = 0;
while (Date.now() - t0 < 14000) {
  const state = await page.evaluate(() => { const w = document.querySelector('.transition-opacity'); return w ? getComputedStyle(w).opacity : "gone"; });
  await page.screenshot({ path: `${dir}/c-${String(i).padStart(3, "0")}-${state}.png`, scale: "css" });
  i++;
}
await browser.close();
