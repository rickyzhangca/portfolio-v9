import type { Point } from "./flux-charge-charge";

/**
 * Points on the outline of an image's opaque area, every `step` px: opaque
 * pixels with a transparent neighbour. `alpha` holds one byte a pixel.
 */
export const findEdgePoints = (
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  step = 2,
  threshold = 128
): Point[] => {
  const opaque = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < width &&
    y < height &&
    (alpha[y * width + x] ?? 0) >= threshold;
  const points: Point[] = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (
        opaque(x, y) &&
        !(
          opaque(x - step, y) &&
          opaque(x + step, y) &&
          opaque(x, y - step) &&
          opaque(x, y + step)
        )
      ) {
        points.push({ x, y });
      }
    }
  }
  return points;
};

/**
 * Two outline points for an arc to jump between, `minLength` to
 * `maxLength` px apart, or undefined when none were found in a few tries.
 */
export const pickArcEnds = (
  edges: readonly Point[],
  random: () => number,
  minLength: number,
  maxLength: number
): [Point, Point] | undefined => {
  if (edges.length < 2) {
    return undefined;
  }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const from = edges[Math.floor(random() * edges.length)];
    const to = edges[Math.floor(random() * edges.length)];
    if (!(from && to)) {
      continue;
    }
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length >= minLength && length <= maxLength) {
      return [from, to];
    }
  }
  return undefined;
};

/**
 * A lightning path from `from` to `to`: midpoint displacement, each level
 * bending the segment sideways by up to `roughness` of its length and
 * halving the bend for the next, so the bolt is jagged at every scale.
 */
export const makeArc = (
  from: Point,
  to: Point,
  random: () => number,
  roughness = 0.28,
  depth = 4
): Point[] => {
  let points: Point[] = [from, to];
  let bend = roughness;
  for (let level = 0; level < depth; level += 1) {
    const next: Point[] = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index] as Point;
      const b = points[index + 1] as Point;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      // Sideways, a fraction of the segment's own length.
      const offset = (random() * 2 - 1) * bend;
      next.push(a, {
        x: (a.x + b.x) / 2 - dy * offset,
        y: (a.y + b.y) / 2 + dx * offset,
      });
    }
    next.push(points.at(-1) as Point);
    points = next;
    bend *= 0.55;
  }
  return points;
};
