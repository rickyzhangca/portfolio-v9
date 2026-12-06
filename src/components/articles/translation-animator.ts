import {
  glyphWidth,
  planScramble,
  scrambleRuns,
  splitGraphemes,
} from "@/lib/text-scramble";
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
 * 2. literal  it turns into a pale word-for-word draft in the source's
 *             order, then flickers through candidate phrasings;
 * 3. settle   every chunk takes its final wording and glides into the
 *             target language's order, darkening to full ink as it goes,
 *             so the motion and the ink finish together.
 */

export type TranslationPhase = "read" | "literal" | "settle";

/** Gap between chunks starting to be read, at most; long blocks read faster. */
const CHUNK_STEP_MS = 60;
const READ_SPAN_MS = 650;
const READ_MS = 180;
/** A quick scramble between two wordings of the same chunk. */
const SWAP_MS = 140;
const LITERAL_HOLD_MS = 260;
const CANDIDATE_MS = 190;
const CANDIDATE_COUNT = 2;
/** Glide into the target's order, with the ink darkening alongside. */
const REORDER_MS = 520;
/** Darkening alone, for a block whose order already reads right. */
const INK_MS = 260;
const GLYPH_RATE_MS = 45;
/** Ink of a draft still being worked on. */
export const DRAFT_OPACITY = 0.3;
/** A candidate this much wider than the final wording is left out. */
const CANDIDATE_SLACK = 1.05;
/**
 * A block's drafts together run no wider than its final text, so they
 * never need a line the finished paragraph does not have.
 */
const DRAFT_BUDGET = 1;
/** Symmetric, so words neither lurch off nor creep into place. */
const SETTLE_EASING = "cubic-bezier(0.65, 0, 0.35, 1)";
const HAN = /\p{Script=Han}/u;
/** Characters that sit flush against their neighbours, without a space. */
const FLUSH = /[\p{Script=Han}，。、；：？！（）《》「」]/u;
const SPACE = /^\s/u;
/** Spaces beside Chinese, which word-for-word Chinese drafts are full of. */
const HAN_SPACE =
  /(?<=[\p{Script=Han}，。、；：？！）》」])\s+|\s+(?=[\p{Script=Han}，。、；：？！（《「])/gu;
const LANGUAGE_TAGS = { cn: "zh-CN", en: "en" } as const;

/** The `lang` a locale's text is marked with. */
export function languageTag(locale: ArticleLocale) {
  return LANGUAGE_TAGS[locale];
}
/** Words, single Han characters (with any punctuation after), and spaces. */
const TOKEN =
  /\s+|\p{Script=Han}[，。、；：？！）》」]*|[^\s\p{Script=Han}]+[，。、；：？！）》」]*/gu;

/** The same curve as `SETTLE_EASING`, for what JavaScript draws. */
export function easeInOut(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Word-for-word Chinese, set solid: spaced out, it ran a line too long. */
function tighten(text: string) {
  return text.trim().replace(HAN_SPACE, "");
}

function textWidth(text: string) {
  return splitGraphemes(text).reduce(
    (sum, character) => sum + glyphWidth(character),
    0
  );
}

/**
 * Keeps a block's drafts within its final text's width: the chunks whose
 * literal draft runs longest show their shortest phrasing instead, until
 * the block fits.
 */
function fitDrafts(plans: ChunkPlan[]) {
  const budget =
    plans.reduce((sum, plan) => sum + textWidth(plan.final), 0) * DRAFT_BUDGET;
  let total = plans.reduce((sum, plan) => sum + textWidth(plan.literal), 0);
  const shortest = (plan: ChunkPlan) =>
    [...plan.candidates, plan.final].reduce((best, text) =>
      textWidth(text) < textWidth(best) ? text : best
    );
  const savings = plans
    .map((plan) => ({
      plan,
      saving: textWidth(plan.literal) - textWidth(shortest(plan)),
    }))
    .filter(({ saving }) => saving > 0)
    .sort((a, b) => b.saving - a.saving);
  for (const { plan, saving } of savings) {
    if (total <= budget) {
      break;
    }
    plan.literal = shortest(plan);
    total -= saving;
  }
}

interface ChunkPlan {
  candidates: string[];
  draftAt: number;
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
  /** Its text is in this language until it is first drafted. */
  sourceLang: string;
  targetLang: string;
  opacity: number;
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

interface Place {
  height: number;
  left: number;
  top: number;
}

/** How far a word slides off its old line and onto its new one, in lines. */
const TRAVEL_SLIDE = 0.8;
/** Where in the move it is out of sight, between the two lines. */
const TRAVEL_HANDOFF = 0.45;

/**
 * Keyframes that bring a word from `from` back to where it now sits. On its
 * own line it slides along the line. A word that changes line does not cut
 * diagonally across the text: it travels the way reading does, sliding off
 * the end of its old line and in from the start of the new one (backwards,
 * when it moves up), fading out of sight between the two.
 */
export function travelKeyframes(from: Place, to: Place): Keyframe[] {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (Math.abs(dy) < Math.max(from.height, to.height) / 2) {
    return [
      { easing: SETTLE_EASING, transform: `translate(${dx}px, ${dy}px)` },
      { transform: "translate(0, 0)" },
    ];
  }
  // Down the page is onward in reading order: leave rightward, arrive from
  // the left. Up the page, the reverse.
  const onward = dy < 0 ? 1 : -1;
  const slide = to.height * TRAVEL_SLIDE * onward;
  return [
    {
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      offset: 0,
      opacity: 1,
      transform: `translate(${dx}px, ${dy}px)`,
    },
    {
      offset: TRAVEL_HANDOFF - 0.01,
      opacity: 0,
      transform: `translate(${dx + slide}px, ${dy}px)`,
    },
    {
      easing: "cubic-bezier(0, 0, 0.2, 1)",
      offset: TRAVEL_HANDOFF + 0.01,
      opacity: 0,
      transform: `translate(${-slide}px, 0)`,
    },
    { offset: 1, opacity: 1, transform: "translate(0, 0)" },
  ];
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
    if (
      Math.abs(from.left - to.left) < 0.5 &&
      Math.abs(from.top - to.top) < 0.5
    ) {
      return;
    }
    element.animate(travelKeyframes(from, to), { duration });
  });
}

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
    const source = orderedChunks(block, from);
    const targetOrder = orderedChunks(block, to);
    const step = Math.min(CHUNK_STEP_MS, READ_SPAN_MS / source.length);
    const plans: ChunkPlan[] = source.map((chunk, index) => {
      const final = chunk[to].trim();
      // Long candidates would add a line only to take it away again.
      const widest = textWidth(final) * CANDIDATE_SLACK;
      return {
        candidates: (
          (to === "en" ? chunk.enAlternates : chunk.cnAlternates) ?? []
        )
          .map(tighten)
          .filter((candidate) => textWidth(candidate) <= widest),
        draftAt: index * step + READ_MS,
        final,
        literal: tighten(to === "en" ? chunk.enLiteral : chunk.cnLiteral),
        readAt: index * step,
        source: chunk[from].trim(),
        targetIndex: targetOrder.indexOf(chunk),
      };
    });
    fitDrafts(plans);
    this.moves = plans.some((plan, index) => plan.targetIndex !== index);
    const lastRead = (source.length - 1) * step;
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

  private wording(chunk: LiveChunk, elapsed: number) {
    if (elapsed >= this.settleAt) {
      return chunk.final;
    }
    const drafted = elapsed - chunk.draftAt;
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
    if (elapsed >= this.settleAt) {
      return "settle";
    }
    if (elapsed >= chunk.draftAt) {
      return "literal";
    }
    return elapsed >= chunk.readAt ? "read" : "waiting";
  }

  /** Full ink while read, pale while drafted, back to full as it settles. */
  private opacityOf(chunk: LiveChunk, elapsed: number) {
    if (elapsed >= this.settleAt) {
      const progress = easeInOut((elapsed - this.settleAt) / this.settleMs);
      return DRAFT_OPACITY + (1 - DRAFT_OPACITY) * progress;
    }
    const fading = (elapsed - chunk.draftAt) / SWAP_MS;
    return 1 - (1 - DRAFT_OPACITY) * Math.min(1, Math.max(0, fading));
  }

  /** Advances to `elapsed` ms; returns whether anything is left to do. */
  tick(elapsed: number) {
    const glyphTick = elapsed - this.lastGlyphs >= GLYPH_RATE_MS;
    if (glyphTick) {
      this.lastGlyphs = elapsed;
    }
    for (const chunk of this.chunks) {
      const phase = this.phaseOf(chunk, elapsed);
      if (phase !== chunk.phase) {
        chunk.phase = phase;
        chunk.element.dataset.phase = phase;
      }
      const opacity = Math.round(this.opacityOf(chunk, elapsed) * 1000) / 1000;
      if (opacity !== chunk.opacity) {
        chunk.opacity = opacity;
        chunk.element.style.opacity = opacity === 1 ? "" : String(opacity);
      }
      const wording = this.wording(chunk, elapsed);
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
