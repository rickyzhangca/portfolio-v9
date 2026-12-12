import { drawDom } from "@/components/liquid-glass/dom-snapshot";
import { isNightTheme, MAX_CAPTURE_DPR } from "./moss-sweep-shared";
import type { CaptureDeskSnapshotOptions } from "./moss-sweep-types";

const TRANSPARENT_RGBA = /rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/u;
const TRANSPARENT_SLASH = /\/\s*0(?:\.0+)?\s*\)$/u;

const isOpaqueCssColor = (color: string): boolean =>
  Boolean(color) &&
  color !== "transparent" &&
  !TRANSPARENT_RGBA.test(color) &&
  !TRANSPARENT_SLASH.test(color);

/**
 * Temporarily restores CSS fallback surfaces on cards whose DOM art is hidden
 * behind presented WebGPU canvases (`[data-folder-css-surface]`,
 * `[data-snapshot-hidden]`) for the synchronous `drawDom`
 * pass, then restores every inline style before returning so no frame ever
 * paints the temporary state.
 */
const withDeskSnapshotFallbacks = <T>(run: () => T): T => {
  const savedBg: [HTMLElement, string][] = [];
  const savedOpacity: [HTMLElement, string][] = [];

  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-folder-css-surface][data-snapshot-bg]"
  )) {
    const bg = el.dataset.snapshotBg;
    if (bg) {
      savedBg.push([el, el.style.background]);
      el.style.background = bg;
    }
  }

  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-snapshot-hidden]"
  )) {
    if (getComputedStyle(el).opacity === "0") {
      savedOpacity.push([el, el.style.opacity]);
      el.style.opacity = "1";
    }
  }

  try {
    return run();
  } finally {
    for (const [el, prev] of savedBg) {
      el.style.background = prev;
    }
    for (const [el, prev] of savedOpacity) {
      el.style.opacity = prev;
    }
  }
};

/**
 * Captures the current viewport DOM into a 2D canvas capped at `dpr <= 1.5`
 * for fast WebGL2 upload inside the refractive wave crest.
 */
export const captureDeskSnapshot = (
  options: CaptureDeskSnapshotOptions = {}
): HTMLCanvasElement => {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const maxDpr = options.maxDpr ?? MAX_CAPTURE_DPR;
  const scale = Math.min(maxDpr, window.devicePixelRatio || 1);

  const snapshot = document.createElement("canvas");
  snapshot.width = Math.max(1, Math.round(vw * scale));
  snapshot.height = Math.max(1, Math.round(vh * scale));

  const context = snapshot.getContext("2d");
  if (!context) {
    return snapshot;
  }

  const dark = isNightTheme();
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  const fallbackBg = dark ? "#080a0e" : "#f4f4f1";
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = isOpaqueCssColor(bodyBg) ? bodyBg : fallbackBg;
  context.fillRect(0, 0, vw, vh);

  withDeskSnapshotFallbacks(() => {
    drawDom(context, document.body, {
      origin: { left: 0, top: 0 },
      region: { bottom: vh, left: 0, right: vw, top: 0 },
      skip: (element) =>
        element.hasAttribute("data-glass-skip") ||
        (element.hasAttribute("data-lamp-stack-card") &&
          element.closest('[data-card-stack-id][data-expanded="false"]') !==
            null),
    });
  });

  return snapshot;
};
