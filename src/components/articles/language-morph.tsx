import { Component, createRef } from "react";
import { preloadDrafts } from "./article-drafts";
import { captureVisible, startBlocks } from "./language-morph-blocks";
import {
  findBlocks,
  getScrollParent,
  prefersReducedMotion,
} from "./language-morph-dom";
import { resetBlock, settleHeights, writeBlocks } from "./language-morph-frame";
import { takeOrigin } from "./language-morph-origin";
import {
  GLYPH_RATE_MS,
  type LanguageMorphProps,
  type MorphSnapshot,
  RELEASE_EVENTS,
  type RunningBlock,
  SLOW_MOTION,
} from "./language-morph-types";

export { setLanguageMorphOrigin } from "./language-morph-origin";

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
    const { anchor, visible } = captureVisible(blocks, this.running);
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
    this.scale = snapshot.origin.slow ? SLOW_MOTION : 1;
    this.running = startBlocks(
      snapshot,
      blocks,
      this.props.locale,
      this.props.slug,
      this.scale
    );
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
    const elapsed = (time - this.startedAt) / this.scale;
    const step = (time - this.lastFrame) / this.scale;
    this.lastFrame = time;
    // Writes first: drafted blocks every frame, scramble glyphs at their own
    // pace, and blocks that have landed.
    const glyphTick = elapsed - this.lastGlyphs >= GLYPH_RATE_MS;
    if (glyphTick) {
      this.lastGlyphs = elapsed;
    }
    writeBlocks(this.running, elapsed, glyphTick, this.props.locale);
    const pending = settleHeights(this.running, elapsed, step);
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
      resetBlock(block);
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
