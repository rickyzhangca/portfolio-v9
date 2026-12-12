import type { ReactNode } from "react";
import type { ScramblePlan } from "@/lib/text-scramble";
import type { ArticleLocale } from "@/types/article";
import type { TranslationAnimator } from "./translation-animator";

/** Leaf text blocks, paired by index between translations. */
export const BLOCK_SELECTOR =
  ".reader-meta, .reader-title, .article-prose :is(p, h2, h3, h4, h5, h6, li)";
/** How fast the ripple spreads from the language button, in px per ms. */
export const RIPPLE_SPEED = 2.4;
/** How long each character cycles through glyphs before it lands. */
export const SCRAMBLE_MS = 320;
export const SCRAMBLE_JITTER_MS = 160;
export const GLYPH_RATE_MS = 45;
/** Time constant of the height glide, in ms, and the pace it never drops
    below, in px per ms, so it arrives without a long, creeping tail. */
export const HEIGHT_EASE_MS = 60;
export const HEIGHT_MIN_SPEED = 0.15;
export const MAX_ANIMATED_BLOCKS = 32;
/** Shift-click plays the switch this many times slower. */
export const SLOW_MOTION = 4;
export const RELEASE_EVENTS = ["wheel", "touchstart", "keydown"] as const;
export const UNSETTLED_CLASS = "language-morph-unsettled";

export interface Origin {
  slow: boolean;
  x: number;
  y: number;
}

export interface LanguageMorphProps {
  children: ReactNode;
  locale: ArticleLocale;
  slug: string;
}

export interface BlockSnapshot {
  height: number;
  index: number;
  /** Computed line height in px; NaN for `normal`. */
  lineHeight: number;
  /** Mid-switch, the text was a scramble frame: it has no draft. */
  interrupted: boolean;
  rect: { left: number; top: number; width: number };
  text: string;
}

export interface MorphSnapshot {
  /** First block on screen and its viewport top, to hold it in place. */
  anchor: { index: number; top: number } | null;
  count: number;
  from: ArticleLocale;
  origin: Origin;
  visible: BlockSnapshot[];
}

export interface RunningBlock {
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
