import {
  HEX_COLOR,
  LIGHTMAP_BASE_HUE_DEG,
  LIGHTMAP_BASE_SAT,
} from "./folder-renderer-constants";

export const hexToTintRgb = (
  hex: string | undefined
): readonly [number, number, number] => {
  const match = hex?.match(HEX_COLOR);
  if (!match) {
    return [1, 1, 1];
  }
  const r = Number.parseInt(match[1], 16);
  const g = Number.parseInt(match[2], 16);
  const b = Number.parseInt(match[3], 16);
  const peak = Math.max(r, g, b, 1);
  return [r / peak, g / peak, b / peak];
};

export const hexToSrgb = (
  hex: string | undefined
): readonly [number, number, number] => {
  const match = hex?.match(HEX_COLOR);
  if (!match) {
    return [1, 1, 1];
  }
  return [
    Number.parseInt(match[1], 16) / 255,
    Number.parseInt(match[2], 16) / 255,
    Number.parseInt(match[3], 16) / 255,
  ];
};

export const rgbToHsl = (
  r: number,
  g: number,
  b: number
): [number, number, number] => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) * 0.5;
  if (d <= 1e-6) {
    return [0, 0, l];
  }
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) {
    h = ((((g - b) / d) % 6) + 6) % 6;
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return [h * 60, s, l];
};

export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const hueMatrix = (angleDeg: number): Mat3 => {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    0.213 + 0.787 * c - 0.213 * s,
    0.715 - 0.715 * c - 0.715 * s,
    0.072 - 0.072 * c + 0.928 * s,
    0.213 - 0.213 * c + 0.143 * s,
    0.715 + 0.285 * c + 0.14 * s,
    0.072 - 0.072 * c - 0.283 * s,
    0.213 - 0.213 * c - 0.787 * s,
    0.715 - 0.715 * c + 0.715 * s,
    0.072 + 0.928 * c + 0.072 * s,
  ];
};

export const satMatrix = (sat: number): Mat3 => [
  0.213 + 0.787 * sat,
  0.715 - 0.715 * sat,
  0.072 - 0.072 * sat,
  0.213 - 0.213 * sat,
  0.715 + 0.285 * sat,
  0.072 - 0.072 * sat,
  0.213 - 0.213 * sat,
  0.715 - 0.715 * sat,
  0.072 + 0.928 * sat,
];

export const mulMat3 = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];

/**
 * Computes the row-major 3×3 color matrix transforming the canonical `188° / 0.45`
 * Cycles `步光` lightmap (`folder-frost-lightmap.webp`) into `tintHex`'s hue &
 * saturation while preserving neutral ivory spine highlights (`[v, v, v] -> [v, v, v]`).
 */
export const computeLightmapColorMatrix = (
  tintHex: string | undefined
): Mat3 => {
  const [r, g, b] = hexToSrgb(tintHex);
  const [tintHue, tintSat] = rgbToHsl(r, g, b);
  const hueDelta = tintHue - LIGHTMAP_BASE_HUE_DEG;
  const satScale = Math.min(1.6, tintSat / LIGHTMAP_BASE_SAT);
  return mulMat3(hueMatrix(hueDelta), satMatrix(satScale));
};

// ---------------------------------------------------------------------------
// Zero-reflow CSS 2D transform parser & live card inverse matrix extractor
// ---------------------------------------------------------------------------
