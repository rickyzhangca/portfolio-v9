import { ARG_SPLIT_RE, TRANSFORM_FN_RE } from "./folder-renderer-constants";

/** 2D affine matrix [a, b, c, d, tx, ty] mapping (x, y) -> (a*x+c*y+tx, b*x+d*y+ty). */
export type Affine2D = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
];

export const IDENTITY_2D: Affine2D = [1, 0, 0, 1, 0, 0];

export const mulAffine2D = (l: Affine2D, r: Affine2D): Affine2D => [
  l[0] * r[0] + l[2] * r[1],
  l[1] * r[0] + l[3] * r[1],
  l[0] * r[2] + l[2] * r[3],
  l[1] * r[2] + l[3] * r[3],
  l[0] * r[4] + l[2] * r[5] + l[4],
  l[1] * r[4] + l[3] * r[5] + l[5],
];

export const parseAngleRad = (raw: string): number => {
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) {
    return 0;
  }
  const lower = raw.trim().toLowerCase();
  if (lower.endsWith("rad")) {
    return value;
  }
  if (lower.endsWith("turn")) {
    return value * Math.PI * 2;
  }
  return (value * Math.PI) / 180;
};

/** Parses an inline CSS `style.transform` string into a 2D affine matrix around top-left `(0, 0)`. */
export const parseCssTransform2D = (transform: string): Affine2D => {
  const trimmed = transform.trim();
  if (!trimmed || trimmed === "none") {
    return IDENTITY_2D;
  }
  let m: Affine2D = IDENTITY_2D;
  TRANSFORM_FN_RE.lastIndex = 0;
  let match = TRANSFORM_FN_RE.exec(trimmed);
  while (match !== null) {
    const fn = (match[1] ?? "").toLowerCase();
    const args = (match[2] ?? "").trim().split(ARG_SPLIT_RE).filter(Boolean);
    const num = (i: number, fallback = 0) => {
      const parsed = Number.parseFloat(args[i] ?? "");
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    switch (fn) {
      case "translate":
      case "translate3d":
        m = mulAffine2D(m, [1, 0, 0, 1, num(0), num(1)]);
        break;
      case "translatex":
        m = mulAffine2D(m, [1, 0, 0, 1, num(0), 0]);
        break;
      case "translatey":
        m = mulAffine2D(m, [1, 0, 0, 1, 0, num(0)]);
        break;
      case "scale":
      case "scale3d": {
        const sx = num(0, 1);
        const sy = args.length > 1 ? num(1, 1) : sx;
        m = mulAffine2D(m, [sx, 0, 0, sy, 0, 0]);
        break;
      }
      case "scalex":
        m = mulAffine2D(m, [num(0, 1), 0, 0, 1, 0, 0]);
        break;
      case "scaley":
        m = mulAffine2D(m, [1, 0, 0, num(0, 1), 0, 0]);
        break;
      case "rotate":
      case "rotatez": {
        const rad = parseAngleRad(args[0] ?? "0");
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        m = mulAffine2D(m, [c, s, -s, c, 0, 0]);
        break;
      }
      case "rotatey":
        // Seen straight on, a turn about the vertical axis foreshortens x.
        m = mulAffine2D(m, [
          Math.cos(parseAngleRad(args[0] ?? "0")),
          0,
          0,
          1,
          0,
          0,
        ]);
        break;
      case "matrix":
        if (args.length >= 6) {
          m = mulAffine2D(m, [
            num(0, 1),
            num(1, 0),
            num(2, 0),
            num(3, 1),
            num(4, 0),
            num(5, 0),
          ]);
        }
        break;
      case "matrix3d":
        if (args.length >= 16) {
          m = mulAffine2D(m, [
            num(0, 1),
            num(1, 0),
            num(4, 0),
            num(5, 1),
            num(12, 0),
            num(13, 0),
          ]);
        }
        break;
      default:
        // Ignore pure-Z transforms (`translateZ`, `scaleZ`, `perspective`).
        break;
    }
    match = TRANSFORM_FN_RE.exec(trimmed);
  }
  return m;
};
