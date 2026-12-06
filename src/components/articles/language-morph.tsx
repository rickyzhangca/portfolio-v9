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
  TranslationAnimator,
  type TranslationPhase,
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
/** Time constant of the height glide, in ms. */
const HEIGHT_EASE_MS = 110;
const MAX_ANIMATED_BLOCKS = 32;
/** Shift-click plays the switch this many times slower. */
const SLOW_MOTION = 4;
const RELEASE_EVENTS = ["wheel", "touchstart", "keydown"] as const;
const UNSETTLED_CLASS = "language-morph-unsettled";

/** Fired on `window` as a drafted switch moves through its steps. */
export const LANGUAGE_MORPH_EVENT = "language-morph";
export interface LanguageMorphEventDetail {
  locale: ArticleLocale;
  /** The step under way, or null once the switch has landed. */
  phase: TranslationPhase | null;
  slow: boolean;
}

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
  /** Ripple delay before a drafted block starts reading, in ms. */
  delay: number;
  element: HTMLElement;
  /** Current, eased height in px; the block's own height glides after it. */
  height: number;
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
  /** The drafted block that starts first narrates the steps. */
  private narrator: RunningBlock | null = null;
  private phase: TranslationPhase | null = null;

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
      // Readers of the page hear the real translation at once.
      const spoken = document.createElement("span");
      spoken.className = "sr-only";
      spoken.textContent = target;
      const visual = document.createElement("span");
      visual.setAttribute("aria-hidden", "true");
      visual.textContent = entry.text;
      element.replaceChildren(spoken, visual);
      // Start at the old height, so the block keeps its place.
      element.style.height = `${entry.height}px`;
      element.style.clipPath = "inset(0 -100vw)";
      const draft =
        drafts && !entry.interrupted
          ? findDraft(drafts, from, entry.text, target)
          : undefined;
      return {
        // A drafted block starts where the ripple first reaches it.
        delay: delayAt(distanceAt(0)),
        element,
        height: entry.height,
        landed: false,
        restore,
        scramble: draft
          ? null
          : planScramble(entry.text, target, {
              delayAt: (share) => delayAt(distanceAt(share)),
              jitter: SCRAMBLE_JITTER_MS,
              random: Math.random,
              scramble: SCRAMBLE_MS,
            }),
        translator: draft
          ? new TranslationAnimator(visual, draft, from, to, this.scale)
          : null,
        visual,
      };
    });
    this.narrator =
      this.running
        .filter((block) => block.translator)
        .sort((a, b) => a.delay - b.delay)[0] ?? null;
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

  private announce(phase: TranslationPhase | null) {
    if (phase === this.phase) {
      return;
    }
    this.phase = phase;
    window.dispatchEvent(
      new CustomEvent<LanguageMorphEventDetail>(LANGUAGE_MORPH_EVENT, {
        detail: { locale: this.props.locale, phase, slow: this.scale > 1 },
      })
    );
  }

  private land(block: RunningBlock) {
    block.landed = true;
    block.element.replaceChildren(...block.restore);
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
    const { narrator } = this;
    if (narrator?.translator) {
      const local = elapsed - narrator.delay;
      this.announce(
        narrator.landed || local < 0 ? null : narrator.translator.phaseAt(local)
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
      const target = natural[index] ?? block.height;
      block.height += (target - block.height) * ease;
      const settled = block.landed && Math.abs(target - block.height) < 0.5;
      if (settled) {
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
      block.element.style.removeProperty("clip-path");
      if (!block.element.getAttribute("style")) {
        block.element.removeAttribute("style");
      }
    }
    this.holdAnchor();
    this.running = [];
    this.narrator = null;
    this.announce(null);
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
