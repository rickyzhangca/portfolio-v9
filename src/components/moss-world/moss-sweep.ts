import { drawDom } from "@/components/liquid-glass/dom-snapshot";
import {
  defaultStyle,
  duration,
  type Front,
  makeParticles,
  newFront,
  type Palette,
  particleAt,
  type Rect,
  type RGB,
  rimLumps,
  waveFront,
} from "@/components/liquid-glass/glass-wave-model";
import {
  type DotBuffer,
  WaveRenderer,
} from "@/components/liquid-glass/glass-wave-renderer";

/**
 * Full-viewport Liquid Glass distortion wave transition between the Desk and
 * Moss World. Built on the vendored Distortion Waves model and WebGL2 renderer
 * (`glass-wave-model.ts`, `glass-wave-renderer.ts`) without modifying files in
 * `src/components/liquid-glass/`.
 */

export type MossSweepDirection = "enter" | "exit";

export interface CaptureDeskSnapshotOptions {
  /** Optional pressed keycap viewport rect to sink and dissolve toward the origin. */
  dissolveKeycapRect?: DOMRect | null;
  /** Cap for snapshot device pixel ratio (defaults to 1.5). */
  maxDpr?: number;
}

export type MossWaveMaskMode = "inside" | "outside";

export interface MossSweepOptions {
  /** Optional initial snapshot of the destination screen (omitted when live WebGPU shows behind). */
  afterScreen?: TexImageSource | null;
  /** Optional snapshot ahead of the wave (omitted when live WebGPU desk shows ahead). */
  beforeScreen?: TexImageSource | null;
  /** "enter" plays the emerald-moss wave; "exit" echoes the desk's day/night palette. */
  direction: MossSweepDirection;
  /** Optional live overlay element whose `clip-path` tracks the exact wavering `o.d = 0` front. */
  maskElement?: HTMLElement | null;
  /** "inside" reveals `maskElement` behind the front; "outside" cuts an expanding hole in `maskElement`. */
  maskMode?: MossWaveMaskMode;
  /** Called once the wave finishes completely (or aborts due to WebGL loss / reduced motion). */
  onDone?: () => void;
  /**
   * Called once the wave front has crossed all four corners of the viewport,
   * allowing the underlying layer to be retired or unmounted with zero visual seam.
   */
  onRevealLive?: () => void;
  /** Wave center in viewport CSS pixels (e.g. pressed keycap center or Back button). */
  origin: { x: number; y: number };
  /** Optional source control size in CSS pixels (defaults to 48 x 48). */
  sourceSize?: { height: number; width: number };
}

export interface MossSweepHandle {
  /** Cancels the active sweep and clears the overlay canvas cleanly. */
  cancel: () => void;
  /** Replaces the revealed screen texture in place if a sharper frame arrives mid-flight. */
  updateAfterScreen: (source: TexImageSource) => void;
}

/** Reference phone viewport area the Distortion Waves style was tuned on (393 x 852). */
const PHONE_AREA = 393 * 852;
/** Default snapshot DPR cap so full-screen captures stay fast (<8ms) and within texture limits. */
const MAX_CAPTURE_DPR = 1.5;
/** Backing DPR cap for the full-viewport WebGL2 wave canvas. */
const MAX_WAVE_DPR = 2;
/** Distance behind the wave front (in wave points) where the canvas hands back to live pixels. */
const LIVE_RELEASE_PT = 80;
/** Playback speed multiplier so full-viewport travel sweeps visibly while rim/specks linger. */
const WAVE_SPEED = 1.18;
/** Default source ring size in CSS px around the origin. */
const DEFAULT_SOURCE_PX = 48;
/** Small positive corner radius in CSS px so edgeSDF avoids a zero-radius corner singularity. */
const VIEWPORT_CORNER_PX = 10;
/** Angular segments used to match `fieldAt`'s wavering `o.d = 0` front in CSS `clip-path`. */
const CLIP_SEGMENTS = 72;

/** Rich botanical emerald palette for entering Moss World without blowing out light desks. */
const MOSS_ENTER_PALETTE: Palette = {
  ahead: [38, 152, 78],
  behind: [8, 84, 42],
  colors: [
    [22, 148, 72],
    [52, 184, 96],
    [14, 118, 58],
    [76, 198, 112],
    [28, 138, 64],
    [44, 172, 92],
    [32, 156, 70],
  ],
};

/** Exit palettes: Nocturne indigo at night, luminous seafoam-emerald by day. */
const EXIT_NIGHT_COLORS = ["#26237a", "#4a4fe0", "#8fa6ff", "#dfe8ff"] as const;
const EXIT_DAY_COLORS = ["#126b3f", "#38a86e", "#76ce9e", "#cbeee0"] as const;

const clamp = (value: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, value));

const rgbOf = (hex: string): RGB => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const blendRgb = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const paletteOf = (colors: readonly string[]): Palette => {
  const [deep, vivid, light, pale] = [0, 1, 2, 3].map((index) =>
    rgbOf(colors[index % colors.length] ?? "#ffffff")
  ) as [RGB, RGB, RGB, RGB];
  return {
    ahead: pale,
    behind: deep,
    colors: [
      vivid,
      light,
      deep,
      pale,
      vivid,
      blendRgb(light, pale, 0.5),
      blendRgb(vivid, deep, 0.5),
    ],
  };
};

const EXIT_NIGHT_PALETTE = paletteOf(EXIT_NIGHT_COLORS);
const EXIT_DAY_PALETTE = paletteOf(EXIT_DAY_COLORS);

const isNightTheme = (): boolean =>
  typeof document !== "undefined" &&
  document.documentElement.classList.contains("dark");

const paletteFor = (direction: MossSweepDirection): Palette => {
  if (direction === "enter") {
    return MOSS_ENTER_PALETTE;
  }
  return isNightTheme() ? EXIT_NIGHT_PALETTE : EXIT_DAY_PALETTE;
};

const supportsWave = (): boolean =>
  typeof window !== "undefined" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Single shared full-viewport canvas and WebGL2 renderer across all sweeps. */
let sharedRenderer: {
  canvas: HTMLCanvasElement;
  renderer: WaveRenderer;
} | null = null;

const getSharedWaveRenderer = () => {
  if (!sharedRenderer || sharedRenderer.renderer.lost) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("data-glass-skip", "");
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "pointer-events-none fixed inset-0 z-[70] h-full w-full";
    sharedRenderer = {
      canvas,
      renderer: new WaveRenderer(canvas, { alpha: true }),
    };
  }
  return sharedRenderer;
};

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
 * Computes a CSS `clip-path` matching `fieldAt(p)`'s exact wavering `o.d = 0`
 * contour (`r(a) = radius - swell * bend(a)`) in viewport CSS pixels.
 * That contour sits right down the middle of the opaque refractive wave crest,
 * so both ahead of and behind the crest the browser renders 100% live content.
 */
const buildWaveClipPath = (
  front: Front,
  k: number,
  vw: number,
  vh: number,
  mode: MossWaveMaskMode
): string => {
  if (!front.launched) {
    return mode === "inside" ? "circle(0px at 0px 0px)" : "";
  }
  if (front.hasCleared) {
    return mode === "inside" ? "" : "circle(0px at 0px 0px)";
  }

  const cx = front.ox * k;
  const cy = front.oy * k;

  if (mode === "inside") {
    const pts: string[] = [];
    for (let i = 0; i < CLIP_SEGMENTS; i += 1) {
      const a = (i / CLIP_SEGMENTS) * Math.PI * 2;
      const bend =
        0.62 * Math.sin(2 * a + front.time * 1.1) +
        0.38 * Math.sin(3 * a - front.time * 1.5 + 1.7);
      const r = Math.max(0, (front.radius - front.swell * bend) * k);
      const x = (cx + Math.cos(a) * r).toFixed(1);
      const y = (cy + Math.sin(a) * r).toFixed(1);
      pts.push(`${x}px ${y}px`);
    }
    return `polygon(${pts.join(",")})`;
  }

  const ringPts: string[] = [];
  for (let i = CLIP_SEGMENTS; i >= 0; i -= 1) {
    const a = ((i % CLIP_SEGMENTS) / CLIP_SEGMENTS) * Math.PI * 2;
    const bend =
      0.62 * Math.sin(2 * a + front.time * 1.1) +
      0.38 * Math.sin(3 * a - front.time * 1.5 + 1.7);
    const r = Math.max(0, (front.radius - front.swell * bend) * k);
    const x = (cx + Math.cos(a) * r).toFixed(1);
    const y = (cy + Math.sin(a) * r).toFixed(1);
    ringPts.push(`${x}px ${y}px`);
  }
  return `polygon(0px 0px, ${vw}px 0px, ${vw}px ${vh}px, 0px ${vh}px, 0px 0px, ${ringPts.join(", ")}, 0px 0px)`;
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

/** Currently active wave controller, if any. */
let activeWave: { cancel: () => void } | null = null;

/** Cancels any in-flight Moss World sweep cleanly. */
export const cancelMossSweep = (): void => {
  activeWave?.cancel();
};

/**
 * Plays a full-viewport Liquid Glass distortion wave from `origin`.
 * Falls back gracefully when reduced motion is preferred or WebGL2 is unavailable.
 */
export const playMossSweep = (options: MossSweepOptions): MossSweepHandle => {
  activeWave?.cancel();

  const {
    afterScreen,
    beforeScreen,
    direction,
    maskElement,
    maskMode = "inside",
    onDone,
    onRevealLive,
    origin,
    sourceSize,
  } = options;

  const noopHandle: MossSweepHandle = {
    cancel: () => undefined,
    updateAfterScreen: () => undefined,
  };

  if (!supportsWave() || typeof document === "undefined") {
    if (maskElement) {
      maskElement.style.clipPath = "";
    }
    onRevealLive?.();
    onDone?.();
    return noopHandle;
  }

  const { canvas, renderer } = getSharedWaveRenderer();
  if (!renderer.ok || renderer.lost) {
    if (maskElement) {
      maskElement.style.clipPath = "";
    }
    onRevealLive?.();
    onDone?.();
    return noopHandle;
  }

  document.body.append(canvas);

  const style = defaultStyle("center");
  // Zero out global pull (`exp(-r/900)`) so `moved` and `own` stay strictly
  // zero outside the refractive wave crest (`floor: 0`), preserving 100% live
  // WebGPU pixels ahead of and behind the moving glass ring.
  const dark = isNightTheme();
  style.pull = 0;
  style.anticipation = 0.08;
  style.easeX1 = 0.34;
  style.easeY1 = 0.86;
  style.easeX2 = 0.28;
  style.easeY2 = 1.0;
  style.amplitude = 28;
  style.aberration = 0.62;
  if (dark) {
    style.strength = direction === "enter" ? 0.78 : 0.74;
  } else {
    style.strength = direction === "enter" ? 0.46 : 0.44;
  }
  style.rimStrength = dark ? 0.72 : 0.56;
  style.hairlineWhite = dark ? 0.85 : 0.35;
  style.lead = dark ? 76 : 42;
  style.tail = dark ? 180 : 118;
  style.palette = paletteFor(direction);
  const totalSeconds = duration(style);
  const particles = makeParticles(style);
  const dots: DotBuffer = {
    count: 0,
    data: new Float32Array(particles.length * 3),
  };
  const front = newFront();
  const spot = { a: 0, x: 0, y: 0 };

  const srcW = Math.max(12, sourceSize?.width ?? DEFAULT_SOURCE_PX);
  const srcH = Math.max(12, sourceSize?.height ?? DEFAULT_SOURCE_PX);

  let currentAfter: TexImageSource | null = afterScreen ?? null;
  let laidOut: {
    heightPt: number;
    k: number;
    source: Rect;
    vh: number;
    vw: number;
    widthPt: number;
  } | null = null;

  const layOut = () => {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    if (
      laidOut &&
      Math.abs(laidOut.vw - vw) < 0.5 &&
      Math.abs(laidOut.vh - vh) < 0.5
    ) {
      return laidOut;
    }

    const maxTex = Math.max(1024, renderer.maxTextureSize || 4096);
    const desiredDpr = Math.min(MAX_WAVE_DPR, window.devicePixelRatio || 1);
    const maxAllowedDpr = Math.min(maxTex / vw, maxTex / vh);
    const dpr = Math.max(0.5, Math.min(desiredDpr, maxAllowedDpr));

    const k = clamp(Math.sqrt((vw * vh) / PHONE_AREA), 0.75, 2.2);
    const widthPt = vw / k;
    const heightPt = vh / k;

    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    style.cornerRadius = VIEWPORT_CORNER_PX / k;

    renderer.setSize(widthPt, heightPt);
    if (!handedBack) {
      if (beforeScreen) {
        renderer.setScreen(
          beforeScreen,
          widthPt,
          heightPt,
          style.blur,
          "content"
        );
      } else {
        renderer.clearScreen("content");
      }
      if (currentAfter) {
        renderer.setScreen(
          currentAfter,
          widthPt,
          heightPt,
          style.blur,
          "revealed"
        );
      } else {
        renderer.clearScreen("revealed");
      }
    }

    const source: Rect = {
      h: srcH / k,
      w: srcW / k,
      x: (origin.x - srcW / 2) / k,
      y: (origin.y - srcH / 2) / k,
    };

    laidOut = { heightPt, k, source, vh, vw, widthPt };
    return laidOut;
  };

  let rafId = 0;
  let stopped = false;
  let revealedLive = false;
  let handedBack = false;

  const triggerRevealLive = () => {
    if (revealedLive) {
      return;
    }
    revealedLive = true;
    onRevealLive?.();
  };

  const cleanup = (notifyDone: boolean) => {
    if (stopped) {
      return;
    }
    stopped = true;
    cancelAnimationFrame(rafId);
    if (maskElement && maskMode === "inside") {
      maskElement.style.clipPath = "";
    }
    renderer.clearScreen("content");
    renderer.clearScreen("revealed");
    renderer.clear();
    canvas.remove();
    if (activeWave === controller) {
      activeWave = null;
    }
    if (notifyDone) {
      triggerRevealLive();
      onDone?.();
    }
  };

  const controller = {
    cancel: () => cleanup(false),
  };
  activeWave = controller;

  const began = performance.now();

  const frame = (now: number) => {
    if (stopped) {
      return;
    }
    if (!canvas.isConnected || renderer.lost) {
      cleanup(true);
      return;
    }

    const progress = clamp(
      ((now - began) * WAVE_SPEED) / (totalSeconds * 1000)
    );
    if (progress >= 1) {
      cleanup(true);
      return;
    }

    const { heightPt, k, source, vh, vw, widthPt } = layOut();
    waveFront(progress, source, widthPt, heightPt, style, null, front);

    if (maskElement && !handedBack) {
      maskElement.style.clipPath = buildWaveClipPath(
        front,
        k,
        vw,
        vh,
        maskMode
      );
    }

    // Once the wave front crosses all viewport corners, clear both screens and
    // drop floor to 0 so the canvas turns 100% transparent over the live scene
    // while the glowing rim and floating particles finish shimmering out.
    if (front.hasCleared && !handedBack) {
      handedBack = true;
      if (maskElement) {
        maskElement.style.clipPath =
          maskMode === "inside" ? "" : "circle(0px at 0px 0px)";
      }
      triggerRevealLive();
      renderer.clearScreen("content");
      renderer.clearScreen("revealed");
    }

    let count = 0;
    for (const particle of particles) {
      particleAt(particle, front, source, style, spot);
      if (spot.a <= 0.002) {
        continue;
      }
      dots.data[count * 3] = spot.x;
      dots.data[count * 3 + 1] = spot.y;
      dots.data[count * 3 + 2] =
        Math.floor(particle.size * 10) + Math.min(spot.a, 0.999);
      count += 1;
    }
    dots.count = count;

    renderer.setBlur(style.blur);
    renderer.render(
      front,
      style,
      rimLumps(
        progress * totalSeconds,
        widthPt,
        heightPt,
        style.cornerRadius,
        style.rimPulse
      ),
      dots,
      handedBack
        ? {
            floor: 0,
            gain: 1,
            release: 0,
            round: false,
            same: false,
          }
        : {
            floor: 0,
            gain: 1,
            release: LIVE_RELEASE_PT,
            round: false,
            same: false,
          }
    );

    rafId = requestAnimationFrame(frame);
  };

  frame(began);

  return {
    cancel: () => cleanup(false),
    updateAfterScreen: (source: TexImageSource) => {
      if (stopped || renderer.lost || handedBack) {
        return;
      }
      currentAfter = source;
      if (laidOut) {
        renderer.setScreen(
          source,
          laidOut.widthPt,
          laidOut.heightPt,
          style.blur,
          "revealed"
        );
      }
    },
  };
};
