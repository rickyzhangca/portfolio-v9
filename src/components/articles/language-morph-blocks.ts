import {
  planScramble,
  scrambleRuns,
  type ScramblePlan,
} from "@/lib/text-scramble";
import { findDraft } from "@/lib/translation-drafts";
import type { ArticleLocale } from "@/types/article";
import { getDrafts } from "./article-drafts";
import { pointAt } from "./language-morph-dom";
import {
  type BlockSnapshot,
  MAX_ANIMATED_BLOCKS,
  type MorphSnapshot,
  RIPPLE_SPEED,
  type RunningBlock,
  SCRAMBLE_JITTER_MS,
  SCRAMBLE_MS,
  UNSETTLED_CLASS,
} from "./language-morph-types";
import { languageTag, TranslationAnimator } from "./translation-animator";

export function captureVisible(blocks: HTMLElement[], running: RunningBlock[]) {
  const shown = new Map(
    running.map((block) => [block.element, block.visual.textContent])
  );
  const viewport = window.innerHeight;
  const visible: BlockSnapshot[] = [];
  let anchor: MorphSnapshot["anchor"] = null;
  blocks.forEach((block, index) => {
    const rect = block.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= viewport) {
      return;
    }
    // Prefer a block whose top is on screen: it can be held exactly.
    if (!anchor || (anchor.top < 0 && rect.top >= 0)) {
      anchor = { index, top: rect.top };
    }
    if (visible.length < MAX_ANIMATED_BLOCKS) {
      const frame = shown.get(block);
      visible.push({
        height: rect.height,
        index,
        interrupted: frame !== undefined,
        lineHeight: Number.parseFloat(getComputedStyle(block).lineHeight),
        rect: { left: rect.left, top: rect.top, width: rect.width },
        text: frame ?? block.textContent ?? "",
      });
    }
  });
  return { anchor, visible };
}

export function startBlocks(
  snapshot: MorphSnapshot,
  blocks: HTMLElement[],
  to: ArticleLocale,
  slug: string,
  scale: number
): RunningBlock[] {
  const { from, origin } = snapshot;
  const drafts = getDrafts(slug);
  const timings = snapshot.visible.flatMap((entry) => {
    const element = blocks[entry.index];
    if (!element) {
      return [];
    }
    const lineHeight =
      Number.parseFloat(getComputedStyle(element).lineHeight) ||
      entry.height ||
      1;
    const lines = Math.max(1, Math.round(entry.height / lineHeight));
    const distanceAt = (share: number) => {
      const point = pointAt(share, entry.rect, lines, lineHeight);
      return Math.hypot(point.x - origin.x, point.y - origin.y);
    };
    return [{ distanceAt, element, entry }];
  });
  // The nearest character turns at once; the rest follow the ripple.
  let nearest = Number.POSITIVE_INFINITY;
  for (const { distanceAt } of timings) {
    for (let share = 0; share <= 1; share += 0.05) {
      nearest = Math.min(nearest, distanceAt(share));
    }
  }
  const delayAt = (distance: number) =>
    Math.max(0, distance - nearest) / RIPPLE_SPEED;
  return timings.map(({ distanceAt, element, entry }) => {
    const target = element.textContent ?? "";
    const restore = Array.from(element.childNodes);
    const finalHeight = element.getBoundingClientRect().height;
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
    // Readers of the page hear the real translation at once.
    const spoken = document.createElement("span");
    spoken.className = "sr-only";
    spoken.textContent = target;
    const visual = document.createElement("span");
    visual.setAttribute("aria-hidden", "true");
    // Old text wraps as its own language did until it turns.
    visual.lang = languageTag(from);
    visual.textContent = entry.text;
    element.replaceChildren(spoken, visual);
    // Start at the old height and leading, so the block keeps its place.
    // While its height catches up with its text, the text is clipped
    // rather than drawn over the next block.
    element.style.height = `${entry.height}px`;
    element.style.clipPath = "inset(0 -100vw)";
    const lineHeights: RunningBlock["lineHeights"] =
      Number.isFinite(entry.lineHeight) &&
      Number.isFinite(lineHeight) &&
      Math.abs(entry.lineHeight - lineHeight) > 0.1
        ? [entry.lineHeight, lineHeight]
        : null;
    if (lineHeights) {
      element.style.lineHeight = `${lineHeights[0]}px`;
    }
    const draft =
      drafts && !entry.interrupted
        ? findDraft(drafts, from, entry.text, target)
        : undefined;
    // A drafted block starts where the ripple first reaches it.
    const delay = delayAt(distanceAt(0));
    const scramble = draft
      ? null
      : planScramble(entry.text, target, {
          delayAt: (share) => delayAt(distanceAt(share)),
          jitter: SCRAMBLE_JITTER_MS,
          random: Math.random,
          scramble: SCRAMBLE_MS,
        });
    const translator = draft
      ? new TranslationAnimator(visual, draft, from, to, scale)
      : null;
    return {
      delay,
      element,
      from: entry.height,
      height: entry.height,
      landed: false,
      leading: entry.lineHeight,
      lineHeights,
      restore,
      scramble,
      span: translator
        ? [delay + translator.turn[0], delay + translator.duration]
        : [delay, scramble?.duration ?? delay],
      to: finalHeight,
      translator,
      visual,
    };
  });
}

export function fitLeading(
  block: RunningBlock,
  measured: number,
  path: number,
  progress: number
) {
  if (!block.lineHeights) {
    return measured;
  }
  const [before, after] = block.lineHeights;
  const lines = Math.max(1, Math.round(measured / block.leading));
  // Blocks with more than lines of text (an image, say) cannot be fitted:
  // their leading simply follows along.
  const leading =
    Math.abs(measured - lines * block.leading) <= 2
      ? Math.min(
          Math.max(before, after),
          Math.max(Math.min(before, after), path / lines)
        )
      : before + (after - before) * progress;
  if (Math.abs(leading - block.leading) > 0.01) {
    block.element.style.lineHeight = `${leading}px`;
  }
  const height = measured + lines * (leading - block.leading);
  block.leading = leading;
  return height;
}

export function writeScramble(
  visual: HTMLSpanElement,
  scramble: ScramblePlan,
  elapsed: number
) {
  visual.replaceChildren(
    ...scrambleRuns(scramble, elapsed).map((run) => {
      if (run.settled) {
        return run.text;
      }
      const unsettled = document.createElement("span");
      unsettled.className = UNSETTLED_CLASS;
      unsettled.textContent = run.text;
      return unsettled;
    })
  );
}
