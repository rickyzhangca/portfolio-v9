import { planScramble, scrambleRuns } from "@/lib/text-scramble";
import {
  orderedChunks,
  type TranslationDraftBlock,
} from "@/lib/translation-drafts";
import type { ArticleLocale } from "@/types/article";

/**
 * Plays one block's translation the way a translator works through it, one
 * meaning chunk at a time, after how translators are observed to work
 * (default literal drafting, then monitoring and revision):
 *
 * 1. read     the source chunk is lit as if the eye passes over it;
 * 2. literal  it turns into a word-for-word draft in the source's order,
 *             then flickers through candidate phrasings;
 * 3. reorder  the chunks slide into the target language's order;
 * 4. polish   each lands on its final wording, in full ink.
 */

export type TranslationPhase = "read" | "literal" | "reorder" | "polish";

/** Gap between chunks starting to be read, at most; long blocks read faster. */
const CHUNK_STEP_MS = 60;
const READ_SPAN_MS = 650;
const READ_MS = 180;
/** A quick scramble between two wordings of the same chunk. */
const SWAP_MS = 140;
const LITERAL_HOLD_MS = 260;
const CANDIDATE_MS = 190;
const CANDIDATE_COUNT = 2;
const REORDER_MS = 560;
/** Time for the ink to darken once a chunk lands on its final wording. */
const POLISH_MS = 280;
const GLYPH_RATE_MS = 45;
const REORDER_EASING = "cubic-bezier(0.2, 0.9, 0.25, 1.05)";
const HAN = /\p{Script=Han}/u;
/** Characters that sit flush against their neighbours, without a space. */
const FLUSH = /[\p{Script=Han}，。、；：？！（）《》「」]/u;
const SPACE = /^\s/u;
/** Words, single Han characters (with any punctuation after), and spaces. */
const TOKEN =
  /\s+|\p{Script=Han}[，。、；：？！）》」]*|[^\s\p{Script=Han}]+[，。、；：？！）》」]*/gu;

interface ChunkPlan {
  candidates: string[];
  final: string;
  literal: string;
  readAt: number;
  source: string;
  /** Position in the target language's order. */
  targetIndex: number;
}

interface ShownText {
  /** Wording it is scrambling away from, until `since + SWAP_MS`. */
  from: string;
  since: number;
  to: string;
}

interface LiveChunk extends ChunkPlan {
  element: HTMLSpanElement;
  phase: TranslationPhase | "waiting";
  shown: ShownText;
}

/**
 * Splits a chunk into one box per word (per character in Chinese) so it can
 * move while still wrapping like text: a chunk-sized box cannot break across
 * lines, and the paragraph turned ragged while it moved.
 */
function tokenize(element: HTMLElement) {
  const text = element.textContent ?? "";
  const tokens: HTMLSpanElement[] = [];
  const nodes = (text.match(TOKEN) ?? []).map((part) => {
    if (SPACE.test(part)) {
      return document.createTextNode(part);
    }
    const token = document.createElement("span");
    token.className = "translation-token";
    token.textContent = part;
    tokens.push(token);
    return token;
  });
  element.replaceChildren(...nodes);
  return tokens;
}

function flip(
  elements: readonly HTMLElement[],
  mutate: () => void,
  duration: number
) {
  const before = elements.map((element) => element.getBoundingClientRect());
  mutate();
  elements.forEach((element, index) => {
    const from = before[index];
    if (!from) {
      return;
    }
    const to = element.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
      return;
    }
    element.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: "translate(0, 0)" },
      ],
      { duration, easing: REORDER_EASING }
    );
  });
}

export class TranslationAnimator {
  readonly duration: number;
  private readonly chunks: LiveChunk[];
  private readonly reorderAt: number;
  private readonly polishAt: number;
  private readonly visual: HTMLElement;
  /** Chunks as currently laid out, and the spaces between them. */
  private order: LiveChunk[] = [];
  /** Whether the target language orders the chunks differently at all. */
  private readonly moves: boolean;
  private gaps: Text[] = [];
  private readonly scale: number;
  private lastGlyphs = Number.NEGATIVE_INFINITY;
  /** Time of the previous tick, to catch the moments a step begins. */
  private previous = Number.NEGATIVE_INFINITY;

  constructor(
    visual: HTMLElement,
    block: TranslationDraftBlock,
    from: ArticleLocale,
    to: ArticleLocale,
    scale: number
  ) {
    this.visual = visual;
    this.scale = scale;
    const source = orderedChunks(block, from);
    const targetOrder = orderedChunks(block, to);
    const step = Math.min(CHUNK_STEP_MS, READ_SPAN_MS / source.length);
    const plans: ChunkPlan[] = source.map((chunk, index) => ({
      candidates: (to === "en" ? chunk.enAlternates : chunk.cnAlternates) ?? [],
      final: chunk[to].trim(),
      literal: (to === "en" ? chunk.enLiteral : chunk.cnLiteral).trim(),
      readAt: index * step,
      source: chunk[from].trim(),
      targetIndex: targetOrder.indexOf(chunk),
    }));
    this.moves = plans.some((plan, index) => plan.targetIndex !== index);
    const lastRead = (source.length - 1) * step;
    this.reorderAt =
      lastRead +
      READ_MS +
      SWAP_MS +
      LITERAL_HOLD_MS +
      CANDIDATE_MS * CANDIDATE_COUNT;
    // A block whose order already reads right goes straight to polishing.
    this.polishAt = this.reorderAt + (this.moves ? REORDER_MS : 0);
    this.duration = this.polishAt + POLISH_MS + SWAP_MS;
    this.chunks = plans.map((plan) => {
      const element = document.createElement("span");
      element.className = "translation-chunk";
      element.textContent = plan.source;
      return {
        ...plan,
        element,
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

  private wording(chunk: LiveChunk, elapsed: number) {
    if (elapsed >= this.polishAt) {
      return chunk.final;
    }
    // The draft holds still while the chunks move.
    const drafted =
      Math.min(elapsed, this.reorderAt) - (chunk.readAt + READ_MS);
    if (drafted < 0) {
      return chunk.source;
    }
    const cycling = drafted - SWAP_MS - LITERAL_HOLD_MS;
    if (cycling < 0 || chunk.candidates.length === 0) {
      return chunk.literal;
    }
    const turn = Math.floor(cycling / CANDIDATE_MS);
    return chunk.candidates[turn % chunk.candidates.length] ?? chunk.literal;
  }

  private phaseOf(chunk: LiveChunk, elapsed: number): LiveChunk["phase"] {
    if (elapsed >= this.polishAt) {
      return "polish";
    }
    if (this.moves && elapsed >= this.reorderAt) {
      return "reorder";
    }
    if (elapsed >= chunk.readAt + READ_MS) {
      return "literal";
    }
    return elapsed >= chunk.readAt ? "read" : "waiting";
  }

  /** Advances to `elapsed` ms; returns whether anything is left to do. */
  tick(elapsed: number) {
    const crossed = (at: number) => this.previous < at && elapsed >= at;
    if (this.moves && crossed(this.reorderAt)) {
      const target = [...this.chunks].sort(
        (a, b) => a.targetIndex - b.targetIndex
      );
      for (const chunk of this.chunks) {
        chunk.phase = "reorder";
        chunk.element.dataset.phase = "reorder";
      }
      flip(
        this.chunks.flatMap((chunk) => tokenize(chunk.element)),
        () => this.lay(target),
        REORDER_MS * this.scale
      );
    }
    const glyphTick = elapsed - this.lastGlyphs >= GLYPH_RATE_MS;
    if (glyphTick) {
      this.lastGlyphs = elapsed;
    }
    this.previous = elapsed;
    for (const chunk of this.chunks) {
      const phase = this.phaseOf(chunk, elapsed);
      if (phase !== chunk.phase) {
        chunk.phase = phase;
        chunk.element.dataset.phase = phase;
        if (phase === "polish") {
          // Back to plain text: the word boxes were only there to move.
          const { textContent } = chunk.element;
          chunk.element.textContent = textContent;
        }
      }
      const wording = this.wording(chunk, elapsed);
      if (wording !== chunk.shown.to) {
        chunk.shown = { from: chunk.shown.to, since: elapsed, to: wording };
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
    return elapsed < this.duration;
  }
}
