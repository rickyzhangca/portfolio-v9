import type { ReactNode } from "react";
import type { PaperSize } from "@/lib/document-motion";

/**
 * The label rides inside the shared paper, which scales between the reader and
 * the card. It hides at once on open, and while the paper moves it is scaled
 * back to its own size each frame, so it can return as soon as the paper does.
 */
export const LABEL_FADE_IN = "opacity 0.16s ease-out";

/** mt-2 (8) + py-1 (8) + text-[11px] (16.5) + mb-1 (4) ≈ 37. */
export const DOCUMENT_LABEL_BLOCK = 37;
/**
 * The paper's top margin (blank, and the preview frame is clear) tucks this
 * far under the label, so the text starts closer beneath it.
 */
export const DOCUMENT_LABEL_OVERLAP = 12;

/** How far up from the card's bottom edge its preview fades out, in card px. */
export const PREVIEW_FADE = 48;
/** Compact cards fade over less and keep their side inset at the bottom too. */
export const COMPACT_PREVIEW_FADE = 28;
/** The least room left under the preview's fade, in card px. */
export const PREVIEW_BOTTOM = 10;

/**
 * Below Tailwind's `sm` the reader paper keeps only a 4px gutter (the reader's
 * viewport padding supplies the rest), so the desktop insets, which bleed the
 * page's 56px blank margins past the card, would push the text over its edges.
 * Compact cards inset the page instead, leaving ~22px around the text.
 */
export const COMPACT_PAPER_PREVIEW_INSET = 20;

/** Crisp cotton-bond sheet corner radius (px), shared by DOM and lit paper shader. */
export const PAPER_CORNER_RADIUS = 3;

export interface PaperCardProjectionProps {
  children: ReactNode;
  /**
   * Mostly hidden, as a card tucked in a closed folder: keeps its last lit
   * frame instead of redrawing while the folder is closed.
   */
  covered?: boolean;
  /**
   * Space between the card's edges and the reader page drawn on it. Negative
   * bleeds the page past the card's sides: only its blank margins overhang,
   * so the text column fills more of the card.
   */
  inset: number;
  label?: string;
  /**
   * Motion reads this only when the dependency changes. Leave it stable
   * across hover so a tucked card does not remeasure.
   */
  layoutDependency?: boolean;
  layoutId?: string;
  open?: boolean;
  /**
   * Where the page's top edge sits on the card, in card px; by default under
   * the label, or as far in as the sides. The shared content box moves with
   * it, so the reader text lands on the preview.
   */
  previewTop?: number;
  /** Quieter shadow while a card is tucked in a closed folder. */
  shadow?: "lifted" | "soft";
  size: PaperSize;
  /** Paper stock under the lamp: smooth for documents, fibrous for articles. */
  stock?: "fibre" | "smooth";
}
