import { easeInOut, languageTag } from "./translation-animator";
import { fitLeading, writeScramble } from "./language-morph-blocks";
import {
  HEIGHT_EASE_MS,
  HEIGHT_MIN_SPEED,
  type RunningBlock,
} from "./language-morph-types";
import type { ArticleLocale } from "@/types/article";

export function landBlock(block: RunningBlock) {
  block.landed = true;
  block.element.replaceChildren(...block.restore);
  block.element.style.removeProperty("line-height");
}

/** Puts a block back on its real content and drops the styles it was given. */
export function resetBlock(block: RunningBlock) {
  if (!block.landed) {
    block.element.replaceChildren(...block.restore);
  }
  block.element.style.removeProperty("height");
  block.element.style.removeProperty("line-height");
  block.element.style.removeProperty("clip-path");
  if (!block.element.getAttribute("style")) {
    block.element.removeAttribute("style");
  }
}

export function writeBlocks(
  running: RunningBlock[],
  elapsed: number,
  glyphTick: boolean,
  locale: ArticleLocale
) {
  for (const block of running) {
    if (block.landed) {
      continue;
    }
    if (block.translator) {
      const local = elapsed - block.delay;
      if (local >= 0 && !block.translator.tick(local)) {
        landBlock(block);
      }
      continue;
    }
    if (!(block.scramble && glyphTick)) {
      continue;
    }
    // Halfway through, most of the text is the new language.
    if (elapsed >= (block.span[0] + block.span[1]) / 2) {
      block.visual.lang = languageTag(locale);
    }
    if (elapsed >= block.scramble.duration) {
      landBlock(block);
      continue;
    }
    writeScramble(block.visual, block.scramble, elapsed);
  }
}

/**
 * One read of every natural height, then the eased heights; returns whether
 * any block is still gliding.
 */
export function settleHeights(
  running: RunningBlock[],
  elapsed: number,
  step: number
) {
  // Then one read of every natural height, then the eased heights.
  for (const block of running) {
    block.element.style.height = "";
  }
  const natural = running.map(
    (block) => block.element.getBoundingClientRect().height
  );
  const ease = 1 - Math.exp(-step / HEIGHT_EASE_MS);
  let pending = false;
  running.forEach((block, index) => {
    let target = natural[index] ?? block.height;
    if (!block.landed) {
      // The height glides straight from old to new, whatever the drafts
      // in between run to; the leading absorbs the difference. Only text
      // too long for any leading in range makes the block grow, so it
      // never overlaps the next one.
      const [start, end] = block.span;
      const progress = easeInOut((elapsed - start) / Math.max(1, end - start));
      const path = block.from + (block.to - block.from) * progress;
      target = Math.max(path, fitLeading(block, target, path, progress));
    }
    const gap = target - block.height;
    const move =
      Math.sign(gap) *
      Math.min(
        Math.abs(gap),
        Math.max(Math.abs(gap) * ease, HEIGHT_MIN_SPEED * step)
      );
    block.height += move;
    if (block.landed && Math.abs(target - block.height) < 0.5) {
      block.height = target;
      block.element.style.removeProperty("clip-path");
    } else {
      pending = true;
      block.element.style.height = `${block.height}px`;
    }
  });
  return pending;
}
