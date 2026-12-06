import { Component, createRef, type ReactNode } from "react";
import {
  planScramble,
  type ScramblePlan,
  scrambleRuns,
} from "@/lib/text-scramble";
import { findDraft } from "@/lib/translation-drafts";
import type { ArticleLocale } from "@/types/article";
import { getDrafts, preloadDrafts } from "./article-drafts";
import {
  easeInOut,
  languageTag,
  TranslationAnimator,
} from "./translation-animator";

/** Leaf text blocks, paired by index between translations. */
const BLOCK_SELECTOR =
  ".reader-meta, .reader-title, .article-prose :is(p, h2, h3, h4, h5, h6, li)";
/** How fast the ripple spreads from the language button, in px per ms. */
const RIPPLE_SPEED = 2.4;
/** How long each character cycles through glyphs before it lands. */
const SCRAMBLE_MS = 320;
const SCRAMBLE_JITTER_MS = 160;
const GLYPH_RATE_MS = 45;
/** Time constant of the height glide, in ms, and the pace it never drops
    below, in px per ms, so it arrives without a long, creeping tail. */
const HEIGHT_EASE_MS = 60;
const HEIGHT_MIN_SPEED = 0.15;
const MAX_ANIMATED_BLOCKS = 32;
/** Shift-click plays the switch this many times slower. */
const SLOW_MOTION = 4;
const RELEASE_EVENTS = ["wheel", "touchstart", "keydown"] as const;
const UNSETTLED_CLASS = "language-morph-unsettled";

interface Origin {
  slow: boolean;
  x: number;
  y: number;
}

let pendingOrigin: Origin | null = null;

/** Where the next switch was asked from; the ripple spreads from there. */
export function setLanguageMorphOrigin(origin: Origin) {
  pendingOrigin = origin;
}

function takeOrigin(): Origin {
  const origin = pendingOrigin ?? {
    slow: false,
    x: window.innerWidth,
    y: window.innerHeight,
  };
  pendingOrigin = null;
  return origin;
}

interface LanguageMorphProps {
  children: ReactNode;
  locale: ArticleLocale;
  slug: string;
}

interface BlockSnapshot {
  height: number;
  index: number;
  /** Computed line height in px; NaN for `normal`. */
  lineHeight: number;
  /** Mid-switch, the text was a scramble frame: it has no draft. */
  interrupted: boolean;
  rect: { left: number; top: number; width: number };
  text: string;
}

interface MorphSnapshot {
  /** First block on screen and its viewport top, to hold it in place. */
  anchor: { index: number; top: number } | null;
  count: number;
  from: ArticleLocale;
  origin: Origin;
  visible: BlockSnapshot[];
}

interface RunningBlock {
  /** Ripple delay before the block starts to change, in ms. */
  delay: number;
  element: HTMLElement;
  /** When it glides from its old height to its new one, in ms. */
  span: readonly [number, number];
  /** Heights before and after, in px. */
  from: number;
  to: number;
  /** Current, eased height in px; the block's own height glides after it. */
  height: number;
  /**
   * Line heights of the two languages, and the one set now. The page's
   * language changes at once, which would set the old text at the new
   * leading; instead the leading stays between the two, chosen so that
   * however many lines the text runs to, they fill the gliding height.
   */
  lineHeights: [number, number] | null;
  leading: number;
  landed: boolean;
  restore: ChildNode[];
  /** Character-level scramble, for blocks without a translation draft. */
  scramble: ScramblePlan | null;
  translator: TranslationAnimator | null;
  /** The text sighted readers see; hidden from assistive tech. */
  visual: HTMLSpanElement;
}

function findBlocks(root: HTMLElement | null) {
  if (!root) {
    return [];
  }
  // A list item that holds paragraphs is animated through them instead.
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter(
    (block) => !block.querySelector(BLOCK_SELECTOR)
  );
}

function getScrollParent(element: HTMLElement) {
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

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Where along a block's lines the character at `share` sits, assuming its
 * text fills each line evenly: good enough to time a ripple by.
 */
function pointAt(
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

/**
 * Translates the blocks on screen from one language into the other when the
 * locale changes, in a ripple that spreads from the language button. Blocks
 * with a translation draft play out like a translator at work (read, draft
 * literally, reorder, polish; see `translation-animator.ts`); the rest
 * scramble character by character. Translations share their block structure,
 * so block `i` of one language is block `i` of the other; when they do not,
 * the switch is instant. Off-screen blocks swap at once, with the first
 * visible block held in place so nothing jumps. Heights glide, and a switch
 * midway scrambles back from the frame on screen.
 */
// biome-ignore lint/style/useReactFunctionComponents: only getSnapshotBeforeUpdate can read the outgoing translation before React replaces it
export class LanguageMorph extends Component<LanguageMorphProps> {
  private readonly root = createRef<HTMLDivElement>();
  private running: RunningBlock[] = [];
  private frame = 0;
  private startedAt = 0;
  private scale = 1;
  private lastGlyphs = Number.NEGATIVE_INFINITY;
  private lastFrame = 0;
  private scroller: HTMLElement | null = null;
  private anchor: { element: HTMLElement; top: number } | null = null;
  private busy: HTMLElement | null = null;

  componentDidMount() {
    preloadDrafts(this.props.slug);
  }

  getSnapshotBeforeUpdate(previous: LanguageMorphProps): MorphSnapshot | null {
    if (previous.locale === this.props.locale || prefersReducedMotion()) {
      this.finish();
      return null;
    }
    const origin = takeOrigin();
    const blocks = findBlocks(this.root.current);
    // Mid-switch, start from what is on screen, not from the finished text.
    const shown = new Map(
      this.running.map((block) => [block.element, block.visual.textContent])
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
    // React updates the title in place: it must find its own text nodes.
    this.finish();
    return {
      anchor,
      count: blocks.length,
      from: previous.locale,
      origin,
      visible,
    };
  }

  componentDidUpdate(
    previous: LanguageMorphProps,
    _state: unknown,
    snapshot: MorphSnapshot | null
  ) {
    if (previous.slug !== this.props.slug) {
      preloadDrafts(this.props.slug);
    }
    const root = this.root.current;
    if (!(snapshot && root)) {
      return;
    }
    const blocks = findBlocks(root);
    if (blocks.length !== snapshot.count) {
      return;
    }
    const { from, origin } = snapshot;
    const to = this.props.locale;
    this.scale = origin.slow ? SLOW_MOTION : 1;
    const drafts = getDrafts(this.props.slug);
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
    this.running = timings.map(({ distanceAt, element, entry }) => {
      const target = element.textContent ?? "";
      const restore = Array.from(element.childNodes);
      const finalHeight = element.getBoundingClientRect().height;
      const lineHeight = Number.parseFloat(
        getComputedStyle(element).lineHeight
      );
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
        ? new TranslationAnimator(visual, draft, from, to, this.scale)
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
    const anchor = snapshot.anchor && blocks[snapshot.anchor.index];
    const scroller =
      (anchor && getScrollParent(anchor)) ?? document.scrollingElement;
    if (!(scroller instanceof HTMLElement)) {
      return;
    }
    this.scroller = scroller;
    this.anchor =
      anchor && snapshot.anchor
        ? { element: anchor, top: snapshot.anchor.top }
        : null;
    this.holdAnchor();
    if (this.running.length === 0) {
      return;
    }
    // Native scroll anchoring would chase the blocks while they reflow.
    scroller.style.overflowAnchor = "none";
    this.busy = root.querySelector("article");
    this.busy?.setAttribute("aria-busy", "true");
    for (const type of RELEASE_EVENTS) {
      window.addEventListener(type, this.releaseAnchor, { passive: true });
    }
    this.startedAt = performance.now();
    this.lastFrame = this.startedAt;
    this.lastGlyphs = Number.NEGATIVE_INFINITY;
    this.frame = requestAnimationFrame(this.tick);
  }

  componentWillUnmount() {
    this.finish();
  }

  /** Keeps the anchor block where the reader saw it as text above reflows. */
  private holdAnchor() {
    if (!(this.anchor && this.scroller)) {
      return;
    }
    const shift =
      this.anchor.element.getBoundingClientRect().top - this.anchor.top;
    if (shift) {
      this.scroller.scrollTop += shift;
    }
  }

  /** The reader scrolled: stop holding the page still under them. */
  private readonly releaseAnchor = () => {
    this.anchor = null;
  };

  /**
   * Sets the leading that makes the block's lines fill `path`, within the
   * two languages' leadings, and returns the text's height at it.
   */
  private fitLeading(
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

  private land(block: RunningBlock) {
    block.landed = true;
    block.element.replaceChildren(...block.restore);
    block.element.style.removeProperty("line-height");
  }

  private readonly tick = (time: number) => {
    const elapsed = (time - this.startedAt) / this.scale;
    const step = (time - this.lastFrame) / this.scale;
    this.lastFrame = time;
    // Writes first: drafted blocks every frame, scramble glyphs at their own
    // pace, and blocks that have landed.
    const glyphTick = elapsed - this.lastGlyphs >= GLYPH_RATE_MS;
    if (glyphTick) {
      this.lastGlyphs = elapsed;
    }
    for (const block of this.running) {
      if (block.landed) {
        continue;
      }
      if (block.translator) {
        const local = elapsed - block.delay;
        if (local >= 0 && !block.translator.tick(local)) {
          this.land(block);
        }
        continue;
      }
      if (!(block.scramble && glyphTick)) {
        continue;
      }
      // Halfway through, most of the text is the new language.
      if (elapsed >= (block.span[0] + block.span[1]) / 2) {
        block.visual.lang = languageTag(this.props.locale);
      }
      if (elapsed >= block.scramble.duration) {
        this.land(block);
        continue;
      }
      block.visual.replaceChildren(
        ...scrambleRuns(block.scramble, elapsed).map((run) => {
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
    // Then one read of every natural height, then the eased heights.
    for (const block of this.running) {
      block.element.style.height = "";
    }
    const natural = this.running.map(
      (block) => block.element.getBoundingClientRect().height
    );
    const ease = 1 - Math.exp(-step / HEIGHT_EASE_MS);
    let pending = false;
    this.running.forEach((block, index) => {
      let target = natural[index] ?? block.height;
      if (!block.landed) {
        // The height glides straight from old to new, whatever the drafts
        // in between run to; the leading absorbs the difference. Only text
        // too long for any leading in range makes the block grow, so it
        // never overlaps the next one.
        const [start, end] = block.span;
        const progress = easeInOut(
          (elapsed - start) / Math.max(1, end - start)
        );
        const path = block.from + (block.to - block.from) * progress;
        target = Math.max(path, this.fitLeading(block, target, path, progress));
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
    this.holdAnchor();
    if (pending) {
      this.frame = requestAnimationFrame(this.tick);
    } else {
      this.finish();
    }
  };

  /** Lands every running block on its real, formatted content. */
  private finish() {
    cancelAnimationFrame(this.frame);
    for (const block of this.running) {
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
    this.holdAnchor();
    this.running = [];
    for (const type of RELEASE_EVENTS) {
      window.removeEventListener(type, this.releaseAnchor);
    }
    this.busy?.removeAttribute("aria-busy");
    this.busy = null;
    this.scroller?.style.removeProperty("overflow-anchor");
    this.scroller = null;
    this.anchor = null;
  }

  render() {
    return (
      <div className="contents" ref={this.root}>
        {this.props.children}
      </div>
    );
  }
}
