import {
  type Front,
  type Particle,
  particleAt,
  type Rect,
  type Spot,
  type WaveStyle,
} from "@/components/liquid-glass/glass-wave-model";
import {
  type DotBuffer,
  WaveRenderer,
} from "@/components/liquid-glass/glass-wave-renderer";

/**
 * One canvas and WebGL2 context for every wave: a browser keeps only a few
 * contexts alive, and a context per switch would lose older ones.
 */
let shared: { canvas: HTMLCanvasElement; renderer: WaveRenderer } | null = null;
export const waveRenderer = () => {
  if (!shared || shared.renderer.lost) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-glass-skip", "");
    canvas.className = "playground-wave";
    shared = { canvas, renderer: new WaveRenderer(canvas, { alpha: true }) };
  }
  return shared;
};

export const supportsWave = () =>
  typeof window !== "undefined" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fills `dots` with the particles still showing; returns how many. */
export const collectDots = (
  particles: readonly Particle[],
  front: Front,
  source: Rect,
  style: WaveStyle,
  spot: Spot,
  dots: DotBuffer
) => {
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
  return count;
};

/** The renderer's last argument: the whole wave, or the colour left behind. */
export const renderLook = (handedBack: boolean, isNight: boolean) =>
  handedBack
    ? {
        floor: 0,
        gain: 1,
        light: !isNight,
        release: 1,
        round: true,
        same: false,
      }
    : {
        floor: 1,
        gain: 1,
        light: !isNight,
        release: 0,
        round: true,
        same: false,
      };
