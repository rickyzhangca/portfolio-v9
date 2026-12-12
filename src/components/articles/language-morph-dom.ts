import { BLOCK_SELECTOR, type BlockSnapshot } from "./language-morph-types";

export function findBlocks(root: HTMLElement | null) {
  if (!root) {
    return [];
  }
  // A list item that holds paragraphs is animated through them instead.
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter(
    (block) => !block.querySelector(BLOCK_SELECTOR)
  );
}

export function getScrollParent(element: HTMLElement) {
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const { overflowY } = getComputedStyle(parent);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
  }
  return null;
}

export function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Where along a block's lines the character at `share` sits, assuming its
 * text fills each line evenly: good enough to time a ripple by.
 */
export function pointAt(
  share: number,
  rect: BlockSnapshot["rect"],
  lines: number,
  lineHeight: number
) {
  const along = Math.min(share, 0.9999) * lines;
  const line = Math.floor(along);
  return {
    x: rect.left + (along - line) * rect.width,
    y: rect.top + (line + 0.5) * lineHeight,
  };
}
