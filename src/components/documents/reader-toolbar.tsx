import type { ReactNode } from "react";
import { tw } from "@/lib/utils";

/**
 * The controls under a reader: a round glass back button on its own, then
 * the page's actions (a glass button, or a glass button group). Every control
 * is 56px tall, as the dark pill they replaced was, so they stay easy to hit.
 */
export const READER_TOOLBAR_CLASS =
  "fixed bottom-6 left-1/2 flex w-max items-center gap-2 whitespace-nowrap";
/**
 * Tinted glass, not clear: clear glass bends a picture of the page, and the
 * page has no way to tell it about a rubber-band overscroll (scroll positions
 * stay clamped and no event fires), so the text inside the glass stood still
 * while the page bounced.
 */
export const READER_GLASS_MATERIAL = "tinted" as const;
/**
 * The tint: tinted glass takes its colour from the control's own background
 * (a button has none of its own, a group defaults to white in both schemes).
 */
const READER_GLASS_FILL =
  "!bg-white !text-neutral-900 dark:!bg-neutral-800 dark:!text-white";
/**
 * The standalone back button: a 56px glass circle, inverted (black by day,
 * white at night) so the way out stands out from the page's actions.
 */
export const READER_BACK_BUTTON_CLASS =
  "!h-14 !w-14 !bg-neutral-900 !px-0 !text-white dark:!bg-white dark:!text-neutral-900 [&_svg]:!size-5";
/** A labelled action on its own: a 56px glass pill. */
export const READER_ACTION_BUTTON_CLASS = tw(
  READER_GLASS_FILL,
  "!h-14 !gap-2 !px-6 !text-base !font-medium [&_svg]:!size-5"
);
/**
 * A group of actions (`size="lg"`), held to the same 56px: its items fill
 * what the glass's padding and its fallback's 1px border leave.
 */
export const READER_BUTTON_GROUP_CLASS = tw(
  READER_GLASS_FILL,
  "!h-14 !text-base !font-medium"
);
export const READER_BUTTON_GROUP_ITEM_CLASS = "!h-full !px-4";

/** A static toolbar for pages that are not opened from the canvas. */
export function ReaderToolbar({ children }: { children: ReactNode }) {
  return (
    <div
      className={tw(READER_TOOLBAR_CLASS, "z-10 -translate-x-1/2")}
      data-reader-toolbar
    >
      {children}
    </div>
  );
}
