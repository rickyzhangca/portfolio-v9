import type { Rect } from "./time-machine";

/** Squircle (superellipse, exponent 4) handle length, as a share of radius. */
const SQUIRCLE_HANDLE = 0.909;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * An SVG path of a rectangle with squircle corners (superellipse, exponent
 * 4, as CSS `corner-shape: squircle`), for `clip-path: path()`.
 */
export const getSquirclePath = (rect: Rect, radius: number) => {
  const { x, y, width, height } = rect;
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = r * SQUIRCLE_HANDLE;
  const right = x + width;
  const bottom = y + height;
  return [
    `M${round(x + r)} ${round(y)}`,
    `H${round(right - r)}`,
    `C${round(right - r + k)} ${round(y)} ${round(right)} ${round(y + r - k)} ${round(right)} ${round(y + r)}`,
    `V${round(bottom - r)}`,
    `C${round(right)} ${round(bottom - r + k)} ${round(right - r + k)} ${round(bottom)} ${round(right - r)} ${round(bottom)}`,
    `H${round(x + r)}`,
    `C${round(x + r - k)} ${round(bottom)} ${round(x)} ${round(bottom - r + k)} ${round(x)} ${round(bottom - r)}`,
    `V${round(y + r)}`,
    `C${round(x)} ${round(y + r - k)} ${round(x + r - k)} ${round(y)} ${round(x + r)} ${round(y)}`,
    "Z",
  ].join(" ");
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** "2025-01" → "Jan 2025". */
export const formatVersionDate = (date: string) => {
  const [year, month] = date.split("-");
  const name = MONTHS[Number(month) - 1];
  return name && year ? `${name} ${year}` : date;
};
