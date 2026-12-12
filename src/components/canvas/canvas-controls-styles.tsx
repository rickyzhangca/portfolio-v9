import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import type { ColorScheme } from "@/lib/color-scheme";

/** 40px glass circles, grown to 44px touch targets on coarse pointers. */
export const ICON_BUTTON =
  "canvas-control canvas-control-face canvas-control-button !h-10 !w-10 !px-0 pointer-coarse:!h-11 pointer-coarse:!w-11";
/**
 * The kit's tabs stood upright with square 32px items (36px on coarse
 * pointers). Their grey well stays: on the card's white glass it is what
 * sets off the white lens. At the kit's 16px the sun (its disc ringed by
 * thin rays) and the 13px "A" read smaller than the moon and the playground
 * icon beside them, so they are drawn at 17px and 15px. At night the well
 * is fainter (3% white, not 8%): the translucent selection has enough
 * contrast without making the whole control lighter than the button below.
 */
export const SCHEME_TABS =
  "relative isolate inline-flex touch-none! flex-col items-center gap-1 rounded-full bg-black/[0.05] p-1 [--scheme-highlight:rgb(255_255_255/0.75)] dark:bg-white/[0.03] dark:[--scheme-highlight:rgb(105_105_105/0.62)]";
// The glass snapshots computed icon colours. A CSS colour transition here
// would bake its first (old theme) frame into the whole landing animation.
export const SCHEME_OPTION =
  "relative inline-flex size-8 cursor-pointer select-none items-center justify-center rounded-full text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#3291ff] pointer-coarse:size-9";
export const RESTING_PILL =
  "pointer-events-none absolute inset-0 rounded-full bg-(--scheme-highlight) shadow-[0_1px_3px_rgb(0_0_0/0.08),inset_0_0.5px_0_rgb(255_255_255/0.85)] dark:shadow-[0_1px_3px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.2)] [[data-glass-traveling]_&]:opacity-0";
export const SCHEME_CARD =
  "canvas-control canvas-control-face inline-flex touch-none flex-col rounded-full border";
/**
 * What the lens reads as the page behind it: the nearest background, alpha
 * ignored. The page's own glides with the lamp for ~450ms and was still the
 * old scheme when the selection changed, so the pressed lens showed the
 * scheme just left. This near-invisible wash flips with `dark` at once.
 */
export const SCHEME_SURFACE =
  "relative inline-flex rounded-full bg-white/[0.01] dark:bg-black/[0.01]";
/**
 * The column of controls. Its near-invisible wash is, as for the tabs, what
 * the glass reads as the page behind it: it turns with `dark` at once, where
 * the page's own background glides with the lamp.
 */
export const TOOLBAR =
  "no-pan fixed right-3 bottom-3 z-50 flex flex-col items-center gap-2 bg-white/[0.01] dark:bg-black/[0.01]";
/**
 * When a press changes the selection, the kit moves the flat highlight to
 * the new option at once and hides it only once the lens has drawn its first
 * frame, two or three frames later, with the lens setting off from the old
 * option: the pill flashed at the destination and back before it slid. Until
 * the lens draws, the destination's highlight stays hidden and the option
 * just left wears the same pill (the highlight's own colours), so the pill
 * stays put until the lens takes it. Both rules end as the lens appears.
 */
export const LAUNCH_HIDE =
  "[&:not([data-glass-moving])_[data-glass-highlight]]:opacity-0";
export const LAUNCH_FROM: Record<ColorScheme, string> = {
  auto: "[&:not([data-glass-moving])_[aria-label=Auto]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Auto]]:transition-none",
  dark: "[&:not([data-glass-moving])_[aria-label=Dark]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Dark]]:transition-none",
  light:
    "[&:not([data-glass-moving])_[aria-label=Light]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Light]]:transition-none",
};
/** How far a press travels before the kit's lens drags (its own threshold). */
export const DRAG_THRESHOLD_PX = 4;
/** Longest wait for the lens; it jumps instead with reduced motion or off screen. */
export const LAUNCH_TIMEOUT_MS = 250;

export const SCHEME_LABELS: Record<ColorScheme, string> = {
  auto: "Auto",
  dark: "Dark",
  light: "Light",
};

export const SCHEME_OPTIONS = [
  { "aria-label": "Auto", label: "A", value: "auto" },
  {
    "aria-label": "Light",
    label: <SunIcon size={17} weight="bold" />,
    value: "light",
  },
  {
    "aria-label": "Dark",
    label: <MoonIcon size={16} weight="bold" />,
    value: "dark",
  },
] as const;
