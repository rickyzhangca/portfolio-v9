import { Component, createRef, type ReactNode } from "react";
import {
  planScramble,
  type ScramblePlan,
  scrambleRuns,
} from "@/lib/text-scramble";
import type { ArticleLocale } from "@/types/article";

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
const RELEASE_EVENTS = ["wheel", "touchstart", "keydown"] as const;
const UNSETTLED_CLASS = "language-morph-unsettled";

interface Point {
  x: number;
  y: number;
}

let pendingOrigin: Point | null = null;

/** Where the next switch was asked from; the ripple spreads from there. */
export function setLanguageMorphOrigin(point: Point) {
  pendingOrigin = point;
}

function takeOrigin(): Point {
  const origin = pendingOrigin ?? {
    x: window.innerWidth,
    y: window.innerHeight,
  };
  pendingOrigin = null;
  return origin;
}

interface LanguageMorphProps {
  children: ReactNode;
  locale: ArticleLocale;
}

interface BlockSnapshot {
  height: number;
  index: number;
  rect: { left: number; top: number; width: number };
  text: string;
}

interface MorphSnapshot {
  /** First block on screen and its viewport top, to hold it in place. */
  anchor: { index: number; top: number } | null;
  count: number;
  origin: Point;
  visible: BlockSnapshot[];
}

interface RunningBlock {
  element: HTMLElement;
  /** Current, eased height in px; the block's own height glides after it. */
  height: number;
  landed: boolean;
  plan: ScramblePlan;
  restore: ChildNode[];
  /** The scrambled text sighted readers see; hidden from assistive tech. */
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
): Point {
  const along = Math.min(share, 0.9999) * lines;
  const line = Math.floor(along);
  return {
    x: rect.left + (along - line) * rect.width,
    y: rect.top + (line + 0.5) * lineHeight,
  };
}

/**
 * Scrambles the blocks on screen from one translation into the other when the
 * locale changes, in a ripple that spreads from the language button across
 * every line. Translations share their block structure, so block `i` of one
 * language is block `i` of the other; when they do not, the switch is
 * instant. Off-screen blocks swap at once, with the first visible block held
 * in place so nothing jumps. Heights glide, and a switch midway scrambles
 * back from the frame on screen.
 */
// biome-ignore lint/style/useReactFunctionComponents: only getSnapshotBeforeUpdate can read the outgoing translation before React replaces it
export class LanguageMorph extends Component<LanguageMorphProps> {
  private readonly root = createRef<HTMLDivElement>();
  private running: RunningBlock[] = [];
  private frame = 0;
  private startedAt = 0;
  private lastGlyphs = Number.NEGATIVE_INFINITY;
  private lastFrame = 0;
  private scroller: HTMLElement | null = null;
  private anchor: { element: HTMLElement; top: number } | null = null;
  private busy: HTMLElement | null = null;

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
        visible.push({
          height: rect.height,
          index,
          rect: { left: rect.left, top: rect.top, width: rect.width },
          text: shown.get(block) ?? block.textContent ?? "",
        });
      }
    });
    // React updates the title in place: it must find its own text nodes.
    this.finish();
    return { anchor, count: blocks.length, origin, visible };
  }

  componentDidUpdate(
    _previous: LanguageMorphProps,
    _state: unknown,
    snapshot: MorphSnapshot | null
  ) {
    const root = this.root.current;
    if (!(snapshot && root)) {
      return;
    }
    const blocks = findBlocks(root);
    if (blocks.length !== snapshot.count) {
      return;
    }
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
        return Math.hypot(
          point.x - snapshot.origin.x,
          point.y - snapshot.origin.y
        );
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
    this.running = timings.map(({ distanceAt, element, entry }) => {
      const plan = planScramble(entry.text, element.textContent ?? "", {
        delayAt: (share) =>
          Math.max(0, distanceAt(share) - nearest) / RIPPLE_SPEED,
        jitter: SCRAMBLE_JITTER_MS,
        random: Math.random,
        scramble: SCRAMBLE_MS,
      });
      const restore = Array.from(element.childNodes);
      // Readers of the page hear the real translation at once.
      const spoken = document.createElement("span");
      spoken.className = "sr-only";
      spoken.textContent = element.textContent;
      const visual = document.createElement("span");
      visual.setAttribute("aria-hidden", "true");
      visual.textContent = entry.text;
      element.replaceChildren(spoken, visual);
      // Start at the old height, so the block keeps its place.
      element.style.height = `${entry.height}px`;
      element.style.clipPath = "inset(0 -100vw)";
      return {
        element,
        height: entry.height,
        landed: false,
        plan,
        restore,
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

  private readonly tick = (time: number) => {
    const elapsed = time - this.startedAt;
    const step = time - this.lastFrame;
    this.lastFrame = time;
    // Writes first: new glyphs (at their own pace) and landed blocks.
    if (time - this.lastGlyphs >= GLYPH_RATE_MS) {
      this.lastGlyphs = time;
      for (const block of this.running) {
        if (block.landed) {
          continue;
        }
        if (elapsed >= block.plan.duration) {
          block.landed = true;
          block.element.replaceChildren(...block.restore);
          continue;
        }
        block.visual.replaceChildren(
          ...scrambleRuns(block.plan, elapsed).map((run) => {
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
