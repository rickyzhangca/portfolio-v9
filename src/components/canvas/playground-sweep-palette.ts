import type { Palette, RGB } from "@/components/liquid-glass/glass-wave-model";

/** The wave's colours by rig, read as Sweep reads four: deep, vivid, light, pale. */
export const NIGHT_COLORS = [
  "#26237a",
  "#4a4fe0",
  "#8fa6ff",
  "#dfe8ff",
] as const;
export const DAY_COLORS = ["#dde2ea", "#ffffff", "#f2f4f8", "#ffffff"] as const;

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

const rgbOf = (hex: string): RGB => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const blend = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Sweep's `paletteOf` for four colours of its own. */
export const paletteOf = (colors: readonly string[]): Palette => {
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
      blend(light, pale, 0.5),
      blend(vivid, deep, 0.5),
    ],
  };
};
