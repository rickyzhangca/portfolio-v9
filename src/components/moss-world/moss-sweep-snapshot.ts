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
 * Subtly depresses, scales inward, and tints the pressed keycap region on the
 * captured 2D desk snapshot so it dissolves directly into the inhaling glass ring.
 */
const applyKeycapDissolve = (
  context: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  rect: DOMRect,
  scale: number,
  dark: boolean
): void => {
  if (rect.width <= 0 || rect.height <= 0) {
    return;
  }

  const patchWidth = Math.max(1, Math.round(rect.width * scale));
  const patchHeight = Math.max(1, Math.round(rect.height * scale));
  const patch = document.createElement("canvas");
  patch.width = patchWidth;
  patch.height = patchHeight;
  const patchContext = patch.getContext("2d");
  if (!patchContext) {
    return;
  }

  patchContext.drawImage(
    sourceCanvas,
    rect.left * scale,
    rect.top * scale,
    rect.width * scale,
    rect.height * scale,
    0,
    0,
    patchWidth,
    patchHeight
  );

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const radius = Math.min(rect.width, rect.height) * 0.24;

  context.save();
  context.beginPath();
  context.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
  context.clip();

  // Recessed socket shadow behind the sinking cap.
  context.fillStyle = dark ? "rgb(6 12 8 / 0.42)" : "rgb(14 28 18 / 0.24)";
  context.fillRect(rect.left, rect.top, rect.width, rect.height);

  // Compress the cap slightly toward the wave origin as if pulled into the glass.
  context.save();
  context.translate(cx, cy);
  context.scale(0.9, 0.9);
  context.globalAlpha = 0.76;
  context.drawImage(
    patch,
    -rect.width / 2,
    -rect.height / 2,
    rect.width,
    rect.height
  );
  context.restore();

  // Soft sunlit emerald glow rising from the center of the dissolving cap.
  const glowRadius = Math.max(rect.width, rect.height) * 0.65;
  const glow = context.createRadialGradient(cx, cy, 0, cx, cy, glowRadius);
  glow.addColorStop(0, "rgb(184 252 128 / 0.28)");
  glow.addColorStop(0.55, "rgb(46 184 96 / 0.14)");
  glow.addColorStop(1, "rgb(16 126 62 / 0)");
  context.fillStyle = glow;
  context.fillRect(rect.left, rect.top, rect.width, rect.height);

  context.restore();
};

/**
 * Temporarily restores CSS fallback surfaces on cards whose DOM art is hidden
 * behind presented WebGPU canvases (`[data-folder-css-surface]`,
 * `[data-snapshot-hidden]`, `[data-keycap]`) for the synchronous `drawDom`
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
    "[data-snapshot-hidden], [data-keycap]"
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
 * for fast WebGL2 upload inside the refractive wave crest. Optionally dissolves
 * a pressed keycap rect toward the wave origin.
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

  if (options.dissolveKeycapRect) {
    applyKeycapDissolve(
      context,
      snapshot,
      options.dissolveKeycapRect,
      scale,
      dark
    );
  }

  return snapshot;
};
