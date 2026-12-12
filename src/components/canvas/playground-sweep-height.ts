/** The popover's height glides between the rigs' panels with the wave. */
const HEIGHT_MS = 420;
const HEIGHT_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Ends the height glide under way, if any, leaving the popover at its own height. */
let settleHeight: (() => void) | null = null;

/**
 * Glides the popover from `from` px tall to the height its new controls
 * take. The popover is anchored at its foot (CSS anchor positioning), so it
 * grows and shrinks upward; the frost is `inset: 0` on it and follows.
 * Returns the height it is heading for.
 */
export const glideHeight = (popover: HTMLElement, from: number) => {
  settleHeight?.();
  const to = popover.getBoundingClientRect().height;
  if (Math.abs(to - from) < 0.5) {
    return to;
  }
  popover.style.transition = "none";
  popover.style.height = `${from}px`;
  popover.getBoundingClientRect();
  popover.style.transition = `height ${HEIGHT_MS}ms ${HEIGHT_EASE}`;
  popover.style.height = `${to}px`;
  const done = () => {
    window.clearTimeout(timer);
    popover.style.height = "";
    popover.style.transition = "";
    settleHeight = null;
  };
  const timer = window.setTimeout(done, HEIGHT_MS + 50);
  settleHeight = done;
  return to;
};
