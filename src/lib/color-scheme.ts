import type { LightingMode } from "@/lib/lamp-config";

/** The visitor's choice: follow the system, or keep the desk light or dark. */
export type ColorScheme = "auto" | "light" | "dark";

export const COLOR_SCHEME_STORAGE_KEY = "color-scheme";
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
export const NOCTURNE_START_ATTRIBUTE = "data-nocturne-start";

export const isColorScheme = (value: unknown): value is ColorScheme =>
  value === "auto" || value === "light" || value === "dark";

/** The lamp mode that shows a colour scheme: the lit desk by day, Nocturne by night. */
export const lightingModeForScheme = (
  scheme: ColorScheme,
  prefersDark: boolean
): LightingMode => {
  const isDark = scheme === "dark" || (scheme === "auto" && prefersDark);
  return isDark ? "nocturne" : "lamp";
};
