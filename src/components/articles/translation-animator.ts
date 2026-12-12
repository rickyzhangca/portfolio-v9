import { planScramble, scrambleRuns } from "@/lib/text-scramble";
import type { TranslationDraftBlock } from "@/lib/translation-drafts";
import type { ArticleLocale } from "@/types/article";
import {
  CANDIDATE_COUNT,
  CANDIDATE_MS,
  FLUSH,
  GLYPH_RATE_MS,
  HAN,
  INK_MS,
  LITERAL_HOLD_MS,
  languageTag,
  READ_MS,
  REORDER_MS,
  SWAP_MS,
} from "./translation-animator-constants";
import { flip, tokenize } from "./translation-animator-motion";
import { type LiveChunk, planChunks } from "./translation-animator-plan";
import {
  chunkOpacity,
  chunkPhase,
  chunkWording,
} from "./translation-animator-timing";

export {
  DRAFT_OPACITY,
  easeInOut,
  languageTag,
  type TranslationPhase,
} from "./translation-animator-constants";
export { travelKeyframes } from "./translation-animator-motion";

export class TranslationAnimator {
  readonly duration: number;
  /**
   * When the text turns into the target language, from the first chunk's
   * draft to the last one's: drafts are in the target's script long before
   * they settle.
   */
  readonly turn: readonly [number, number];
  private readonly chunks: LiveChunk[];
  /** When every chunk takes its final wording and starts to settle. */
  private readonly settleAt: number;
  private readonly settleMs: number;
  private readonly visual: HTMLElement;
  /** Chunks as currently laid out, and the spaces between them. */
  private order: LiveChunk[] = [];
  /** Whether the target language orders the chunks differently at all. */
  private readonly moves: boolean;
  private gaps: Text[] = [];
  private readonly scale: number;
  private lastGlyphs = Number.NEGATIVE_INFINITY;
  private settled = false;

  constructor(
    visual: HTMLElement,
    block: TranslationDraftBlock,
    from: ArticleLocale,
    to: ArticleLocale,
    scale: number
  ) {
    this.visual = visual;
    this.scale = scale;
    const { lastRead, plans } = planChunks(block, from, to);
    this.moves = plans.some((plan, index) => plan.targetIndex !== index);
    this.settleAt =
      lastRead +
      READ_MS +
      SWAP_MS +
      LITERAL_HOLD_MS +
      CANDIDATE_MS * CANDIDATE_COUNT;
    this.turn = [READ_MS, lastRead + READ_MS + SWAP_MS];
    this.settleMs = this.moves ? REORDER_MS : INK_MS;
    this.duration = this.settleAt + this.settleMs;
    this.chunks = plans.map((plan) => {
      const element = document.createElement("span");
      element.className = "translation-chunk";
      element.textContent = plan.source;
      // Each chunk wraps and shapes as the language it shows: English set
      // as Chinese ran a line longer, and Han took Japanese forms as English.
      element.lang = languageTag(from);
      return {
        ...plan,
        element,
        sourceLang: languageTag(from),
        targetLang: languageTag(to),
        opacity: 1,
        phase: "waiting",
        // Nothing to swap until the chunk is first drafted.
        shown: {
          from: plan.source,
          since: Number.NEGATIVE_INFINITY,
          to: plan.source,
        },
      };
    });
    this.lay(this.chunks);
  }

  /** Puts chunk elements in `order`, with a gap node between each two. */
  private lay(order: LiveChunk[]) {
    this.order = order;
    this.gaps = order.slice(1).map(() => document.createTextNode(""));
    const nodes: Node[] = [];
    order.forEach((chunk, index) => {
      const gap = this.gaps[index - 1];
      if (gap) {
        nodes.push(gap);
      }
      nodes.push(chunk.element);
    });
    this.visual.replaceChildren(...nodes);
    this.space();
  }

  /**
   * Spaces chunks by what they show now, not by language: a word-for-word
   * English draft still sits in Chinese order, and Chinese runs flush.
   */
  private space() {
    this.gaps.forEach((gap, index) => {
      const before = this.order[index]?.element.textContent ?? "";
      const after = this.order[index + 1]?.element.textContent ?? "";
      const last = before.at(-1);
      const [first] = after;
      const text =
        last && first && !(FLUSH.test(last) || FLUSH.test(first)) ? " " : "";
      if (gap.data !== text) {
        gap.data = text;
      }
    });
  }

  /** Advances to `elapsed` ms; returns whether anything is left to do. */
  tick(elapsed: number) {
    const glyphTick = elapsed - this.lastGlyphs >= GLYPH_RATE_MS;
    if (glyphTick) {
      this.lastGlyphs = elapsed;
    }
    for (const chunk of this.chunks) {
      const phase = chunkPhase(chunk, elapsed, this.settleAt);
      if (phase !== chunk.phase) {
        chunk.phase = phase;
        chunk.element.dataset.phase = phase;
      }
      const opacity =
        Math.round(
          chunkOpacity(chunk, elapsed, this.settleAt, this.settleMs) * 1000
        ) / 1000;
      if (opacity !== chunk.opacity) {
        chunk.opacity = opacity;
        chunk.element.style.opacity = opacity === 1 ? "" : String(opacity);
      }
      const wording = chunkWording(chunk, elapsed, this.settleAt);
      if (wording !== chunk.shown.to) {
        chunk.shown = { from: chunk.shown.to, since: elapsed, to: wording };
        chunk.element.lang =
          wording === chunk.source ? chunk.sourceLang : chunk.targetLang;
      }
      // Only a change of script scrambles (the first draft); a new
      // candidate or the final wording replaces the last one quietly.
      const swapping =
        elapsed - chunk.shown.since < SWAP_MS &&
        HAN.test(chunk.shown.from) !== HAN.test(chunk.shown.to);
      if (swapping && glyphTick) {
        const plan = planScramble(chunk.shown.from, chunk.shown.to, {
          delayAt: (share) => share * SWAP_MS * 0.4,
          jitter: SWAP_MS * 0.3,
          random: Math.random,
          scramble: SWAP_MS * 0.3,
        });
        chunk.element.textContent = scrambleRuns(
          plan,
          elapsed - chunk.shown.since
        )
          .map((run) => run.text)
          .join("");
      } else if (!swapping && chunk.element.textContent !== chunk.shown.to) {
        chunk.element.textContent = chunk.shown.to;
      }
    }
    this.space();
    // Final wording is in place: glide it into the target's order.
    if (this.moves && !this.settled && elapsed >= this.settleAt) {
      this.settled = true;
      const target = [...this.chunks].sort(
        (a, b) => a.targetIndex - b.targetIndex
      );
      const remaining = this.settleAt + REORDER_MS - elapsed;
      flip(
        this.chunks.flatMap((chunk) => tokenize(chunk.element)),
        () => this.lay(target),
        Math.max(0, remaining) * this.scale
      );
    }
    return elapsed < this.duration;
  }
}
