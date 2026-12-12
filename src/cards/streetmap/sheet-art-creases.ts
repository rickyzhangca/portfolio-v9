import {
  FOLD_COLUMNS,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  SHEET_HEIGHT,
  SHEET_WIDTH,
} from "@/lib/map-fold";

/** A small seeded generator, so the paper wears the same way every time. */
const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
};

/** Smooth 1D noise in [0, 1]: seeded values every `period` px, eased between. */
const createNoise = (random: () => number, length: number, period: number) => {
  const values = Array.from({ length: Math.ceil(length / period) + 2 }, random);
  return (t: number) => {
    const at = t / period;
    const i = Math.floor(at);
    const f = at - i;
    const ease = f * f * (3 - 2 * f);
    return values[i] + (values[i + 1] - values[i]) * ease;
  };
};

const PAPER_LIGHT = "255,253,246";
/** Half the width of the paper's rounding over a fold, in sheet px. */
const BAND = 5;
const FIBRE_DARK = "20,18,16";

/**
 * Folds pressed into the paper. A crease is not a dashed rule: the fibres
 * break along one slightly wavering line, the paper rounds over it (a soft
 * light band along a mountain fold, a shaded one along a valley), and ink
 * cracks off the ridge in fine specks, more in some stretches than others
 * and most where folds cross or meet the edge. Accordion folds alternate
 * mountain and valley; the back of the sheet sees each the other way round.
 */
export const drawCreases = (
  context: CanvasRenderingContext2D,
  seed: number,
  side: 1 | -1
) => {
  const random = createRandom(seed);
  context.save();
  /** A crease from (x0, y0) along unit (dx, dy), `length` px long. */
  const crease = (
    x0: number,
    y0: number,
    dx: number,
    dy: number,
    length: number,
    mountain: boolean,
    stress: readonly number[]
  ) => {
    const nx = -dy;
    const ny = dx;
    const wander = createNoise(random, length, 40);
    const wear = createNoise(random, length, 18);
    const depth = createNoise(random, length, 70);
    const offset = (t: number) => (wander(t) - 0.5) * 0.7;
    const near = (t: number) => {
      let closest = Number.POSITIVE_INFINITY;
      for (const point of stress) {
        closest = Math.min(closest, Math.abs(t - point));
      }
      return Math.max(0, 1 - closest / 26);
    };
    // The paper rounding over the fold: a soft band either side.
    const step = 4;
    for (let t = 0; t < length; t += step) {
      const strength = 0.55 + 0.45 * depth(t);
      const cx = x0 + dx * t + nx * offset(t);
      const cy = y0 + dy * t + ny * offset(t);
      const gradient = context.createLinearGradient(
        cx - nx * BAND,
        cy - ny * BAND,
        cx + nx * BAND,
        cy + ny * BAND
      );
      const tone = mountain ? PAPER_LIGHT : FIBRE_DARK;
      const peak = (mountain ? 0.08 : 0.07) * strength;
      gradient.addColorStop(0, `rgba(${tone},0)`);
      gradient.addColorStop(0.5, `rgba(${tone},${peak.toFixed(3)})`);
      gradient.addColorStop(1, `rgba(${tone},0)`);
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(cx - nx * BAND, cy - ny * BAND);
      context.lineTo(cx - nx * BAND + dx * step, cy - ny * BAND + dy * step);
      context.lineTo(cx + nx * BAND + dx * step, cy + ny * BAND + dy * step);
      context.lineTo(cx + nx * BAND, cy + ny * BAND);
      context.closePath();
      context.fill();
    }
    // The broken fibres: one hairline, shaded on its far side.
    context.lineWidth = 0.45;
    context.lineCap = "round";
    context.lineJoin = "round";
    const hairline = (shift: number, color: string) => {
      context.strokeStyle = color;
      context.beginPath();
      for (let t = 0; t <= length; t += 6) {
        const o = offset(t) + shift;
        const x = x0 + dx * t + nx * o;
        const y = y0 + dy * t + ny * o;
        if (t === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      }
      context.stroke();
    };
    hairline(0, `rgba(${FIBRE_DARK},${mountain ? 0.04 : 0.08})`);
    hairline(mountain ? 0.6 : -0.6, `rgba(${PAPER_LIGHT},0.1)`);
    // Ink cracked off the ridge: specks, clustered by the wear noise.
    const rub = mountain ? 1 : 0.35;
    context.fillStyle = `rgb(${PAPER_LIGHT})`;
    for (let t = 0; t < length; t += 0.6) {
      const worn = wear(t) ** 5 * 0.8 + near(t) * 0.5;
      if (random() > worn * rub) {
        continue;
      }
      // Cracks run along the fold: thin streaks rather than dots.
      const along = 0.5 + random() * 1.6;
      const across = 0.12 + random() * 0.22;
      const o = offset(t) + (random() - 0.5) * 0.6;
      context.globalAlpha = 0.15 + random() * 0.35;
      context.beginPath();
      context.ellipse(
        x0 + dx * t + nx * o,
        y0 + dy * t + ny * o,
        along,
        across,
        Math.atan2(dy, dx),
        0,
        Math.PI * 2
      );
      context.fill();
    }
    context.globalAlpha = 1;
  };
  const crossings: number[] = [];
  for (let column = 1; column < FOLD_COLUMNS; column += 1) {
    crossings.push(column * PANEL_WIDTH);
  }
  for (const [i, x] of crossings.entries()) {
    crease(x, 0, 0, 1, SHEET_HEIGHT, (i % 2 === 0) === side > 0, [
      0,
      PANEL_HEIGHT,
      SHEET_HEIGHT,
    ]);
  }
  crease(0, PANEL_HEIGHT, 1, 0, SHEET_WIDTH, side < 0, [
    0,
    ...crossings,
    SHEET_WIDTH,
  ]);
  // Where folds cross, the paper is worked most: a small rubbed patch.
  for (const x of crossings) {
    const patch = context.createRadialGradient(
      x,
      PANEL_HEIGHT,
      0,
      x,
      PANEL_HEIGHT,
      4
    );
    patch.addColorStop(0, `rgba(${PAPER_LIGHT},0.2)`);
    patch.addColorStop(1, `rgba(${PAPER_LIGHT},0)`);
    context.fillStyle = patch;
    context.fillRect(x - 4, PANEL_HEIGHT - 4, 8, 8);
  }
  context.restore();
};
