import type { MossSweepDirection } from "./moss-sweep-types";
import type { Palette, RGB } from "@/components/liquid-glass/glass-wave-model";
import { WaveRenderer } from "@/components/liquid-glass/glass-wave-renderer";

/** Reference phone viewport area the Distortion Waves style was tuned on (393 x 852). */
export const PHONE_AREA = 393 * 852;
/** Default snapshot DPR cap so full-screen captures stay fast (<8ms) and within texture limits. */
export const MAX_CAPTURE_DPR = 1.5;
/** Backing DPR cap for the full-viewport WebGL2 wave canvas. */
export const MAX_WAVE_DPR = 2;
/** Distance behind the wave front (in wave points) where the canvas hands back to live pixels. */
export const LIVE_RELEASE_PT = 80;
/** Playback speed multiplier so full-viewport travel sweeps visibly while rim/specks linger. */
export const WAVE_SPEED = 1.18;
/** Default source ring size in CSS px around the origin. */
export const DEFAULT_SOURCE_PX = 48;
/** Small positive corner radius in CSS px so edgeSDF avoids a zero-radius corner singularity. */
export const VIEWPORT_CORNER_PX = 10;
/** Angular segments used to match `fieldAt`'s wavering `o.d = 0` front in CSS `clip-path`. */
export const CLIP_SEGMENTS = 72;

/** Luminous sky-cerulean & twilight-gold palette for entering the cloud sea. */
const MOSS_ENTER_PALETTE: Palette = {
  ahead: [82, 146, 214],
  behind: [22, 54, 108],
  colors: [
    [42, 104, 186],
    [96, 158, 224],
    [28, 72, 146],
    [186, 206, 232],
    [232, 206, 162],
    [62, 128, 202],
    [36, 86, 164],
  ],
};

/** Exit palettes: Nocturne indigo at night, luminous seafoam-emerald by day. */
const EXIT_NIGHT_COLORS = ["#26237a", "#4a4fe0", "#8fa6ff", "#dfe8ff"] as const;
const EXIT_DAY_COLORS = ["#126b3f", "#38a86e", "#76ce9e", "#cbeee0"] as const;

export const clamp = (value: number, min = 0, max = 1): number =>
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

export const isNightTheme = (): boolean =>
  typeof document !== "undefined" &&
  document.documentElement.classList.contains("dark");

export const paletteFor = (direction: MossSweepDirection): Palette => {
  if (direction === "enter") {
    return MOSS_ENTER_PALETTE;
  }
  return isNightTheme() ? EXIT_NIGHT_PALETTE : EXIT_DAY_PALETTE;
};

export const supportsWave = (): boolean =>
  typeof window !== "undefined" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Single shared full-viewport canvas and WebGL2 renderer across all sweeps. */
let sharedRenderer: {
  canvas: HTMLCanvasElement;
  renderer: WaveRenderer;
} | null = null;

export const getSharedWaveRenderer = () => {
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
