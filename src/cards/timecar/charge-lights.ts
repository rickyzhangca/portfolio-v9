import { LAMPS, TWINKLE_LIFE_MS } from "./charge-config";

export interface Twinkle {
  born: number;
  size: number;
  violet: boolean;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

export const drawTwinkle = (
  context: CanvasRenderingContext2D,
  twinkle: Twinkle,
  now: number
) => {
  const elapsed = (now - twinkle.born) / 1000;
  const t = (now - twinkle.born) / TWINKLE_LIFE_MS;
  const strength = Math.sin(Math.PI * t);
  const size = twinkle.size * (0.45 + 0.65 * strength);
  const x = twinkle.x + twinkle.vx * elapsed;
  const y = twinkle.y + twinkle.vy * elapsed;
  const tint = twinkle.violet ? "195, 105, 255" : "55, 190, 255";
  context.save();
  context.globalCompositeOperation = "lighter";
  const bloom = context.createRadialGradient(x, y, 0, x, y, size * 1.6);
  bloom.addColorStop(0, `rgba(255, 255, 255, ${0.98 * strength})`);
  bloom.addColorStop(0.28, `rgba(225, 248, 255, ${0.75 * strength})`);
  bloom.addColorStop(0.58, `rgba(${tint}, ${0.38 * strength})`);
  bloom.addColorStop(1, `rgba(${tint}, 0)`);
  context.fillStyle = bloom;
  context.fillRect(x - size * 1.6, y - size * 1.6, size * 3.2, size * 3.2);
  context.restore();
};

const drawLens = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  rgb: string,
  strength: number
) => {
  for (const { radius, opacity } of LAMPS.bloom) {
    const bloom = context.createRadialGradient(x, y, 0, x, y, radius);
    for (const share of [0, 0.15, 0.35, 0.6, 1]) {
      const falloff = 1 / (1 + (share * 6) ** 2) - share * 0.027;
      bloom.addColorStop(
        share,
        `rgba(${rgb}, ${Math.max(0, opacity * strength * falloff).toFixed(4)})`
      );
    }
    context.fillStyle = bloom;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const core = context.createRadialGradient(x, y, 0, x, y, 2.6);
  core.addColorStop(0, `rgba(255, 255, 255, ${strength})`);
  core.addColorStop(0.5, `rgba(255, 255, 250, ${0.85 * strength})`);
  core.addColorStop(1, "rgba(255, 255, 250, 0)");
  context.save();
  context.translate(x, y);
  context.scale(0.6, 1);
  context.translate(-x, -y);
  context.fillStyle = core;
  context.fillRect(x - 3, y - 3, 6, 6);
  context.restore();
};

export const drawCarLamps = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  heads: number,
  tails: number
) => {
  if (heads <= 0.01 && tails <= 0.01) {
    return;
  }
  for (const lamp of LAMPS.heads) {
    drawLens(context, lamp.x * width, lamp.y * height, "255, 240, 205", heads);
  }
  for (const lamp of LAMPS.tails) {
    drawLens(
      context,
      lamp.x * width,
      lamp.y * height,
      "255, 45, 35",
      tails * 0.8
    );
  }
};
