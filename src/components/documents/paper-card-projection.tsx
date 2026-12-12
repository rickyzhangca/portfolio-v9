import { cancelFrame, frame, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import { SPRING_PRESETS } from "@/lib/animation";
import {
  getDocumentContentLayoutId,
  getDocumentLayoutId,
  getPaperPreviewLayout,
  type PaperSize,
} from "@/lib/document-motion";
import { tw } from "@/lib/utils";

/**
 * The label rides inside the shared paper, which scales between the reader and
 * the card. It hides at once on open, and while the paper moves it is scaled
 * back to its own size each frame, so it can return as soon as the paper does.
 */
const LABEL_FADE_IN = "opacity 0.16s ease-out";

/** mt-2 (8) + py-1 (8) + text-[11px] (16.5) + mb-1 (4) ≈ 37. */
const DOCUMENT_LABEL_BLOCK = 37;
/**
 * The paper's top margin (blank, and the preview frame is clear) tucks this
 * far under the label, so the text starts closer beneath it.
 */
const DOCUMENT_LABEL_OVERLAP = 12;

/** How far up from the card's bottom edge its preview fades out, in card px. */
const PREVIEW_FADE = 48;
/** Compact cards fade over less and keep their side inset at the bottom too. */
const COMPACT_PREVIEW_FADE = 28;
/** The least room left under the preview's fade, in card px. */
const PREVIEW_BOTTOM = 10;

/**
 * Below Tailwind's `sm` the reader paper keeps only a 4px gutter (the reader's
 * viewport padding supplies the rest), so the desktop insets, which bleed the
 * page's 56px blank margins past the card, would push the text over its edges.
 * Compact cards inset the page instead, leaving ~22px around the text.
 */
export const COMPACT_PAPER_PREVIEW_INSET = 20;

/** Crisp cotton-bond sheet corner radius (px), shared by DOM and lit paper shader. */
const PAPER_CORNER_RADIUS = 3;

interface PaperCardProjectionProps {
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

export function PaperCardProjection({
  children,
  covered = false,
  inset,
  label,
  layoutDependency,
  layoutId,
  open = false,
  previewTop,
  shadow = "lifted",
  size,
  stock = "fibre",
}: PaperCardProjectionProps) {
  const reducedMotion = useReducedMotion();
  const { layout } = useCanvasEnvironment();
  const { articleOpen, articleSource } = useCanvasSession();
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const correctLabelRef = useRef<(() => void) | null>(null);
  const stopCorrectingLabel = useCallback(() => {
    if (correctLabelRef.current) {
      cancelFrame(correctLabelRef.current);
      correctLabelRef.current = null;
    }
    if (labelRef.current) {
      labelRef.current.style.transform = "";
    }
  }, []);
  const startCorrectingLabel = useCallback(() => {
    stopCorrectingLabel();
    // Runs after Motion has written the paper's transform for this frame.
    // Both boxes share the canvas transform, so their ratio is the paper's own
    // layout scale, which the label undoes from the paper's top-left corner.
    const correct = () => {
      const labelElement = labelRef.current;
      const card = frameRef.current?.getBoundingClientRect();
      const paper = surfaceRef.current?.getBoundingClientRect();
      if (!(labelElement && card && paper?.width && paper.height)) {
        return;
      }
      labelElement.style.transform = `scale(${card.width / paper.width}, ${card.height / paper.height})`;
    };
    correctLabelRef.current = correct;
    frame.postRender(correct, true);
  }, [stopCorrectingLabel]);
  useEffect(() => stopCorrectingLabel, [stopCorrectingLabel]);
  const preview = getPaperPreviewLayout(
    size,
    layout.compact ? COMPACT_PAPER_PREVIEW_INSET : inset
  );
  // The shared content box keeps the paper's proportions so Motion scales it
  // uniformly, as it does the reader's, and carries any offset: the reader
  // text crossfades with the preview, and a box stretched under the label or a
  // preview shifted inside it doubled every line mid-flight. The box may run
  // past the card's edge; the visible preview stops at the card's inset.
  const contentTop =
    previewTop ??
    (label ? DOCUMENT_LABEL_BLOCK - DOCUMENT_LABEL_OVERLAP : preview.y);
  const previewBottom = layout.compact
    ? COMPACT_PAPER_PREVIEW_INSET
    : Math.max(preview.y, PREVIEW_BOTTOM);
  const previewFade = layout.compact ? COMPACT_PREVIEW_FADE : PREVIEW_FADE;
  const visibleHeight = size.height - previewBottom - contentTop;
  const previewHeight = visibleHeight / preview.scale;
  const isOpening =
    open ||
    (layoutId !== undefined &&
      articleOpen &&
      articleSource !== null &&
      layoutId ===
        getDocumentLayoutId(articleSource.itemId, articleSource.cardId));
  // Only remeasure/project when opening or closing the reader (or when the
  // caller supplies an explicit dependency); unrelated re-renders during
  // folder flights or Time Machine returns must never FLIP the paper away
  // from its frame, lighting canvas and shadow.
  const effectiveLayoutDependency = layoutDependency ?? isOpening;
  // The shared paper exceeds the fixed hit area while returning.
  return (
    <div
      // Isolated so the lamp's shadow canvas sits behind the paper.
      className="relative isolate"
      data-paper-frame
      ref={frameRef}
      style={{ height: size.height, width: size.width }}
    >
      {/* Night-only paper edges: the wrapper follows the day/night blend
          frame by frame, the inner fade belongs to the opening motion. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-(--night)"
      >
        <div
          className={tw(
            "absolute inset-0 rounded-[3px]",
            shadow === "soft"
              ? "shadow-[0_4px_12px_rgba(0,0,0,0.4)]"
              : "shadow-[0_2px_0_-0.5px_#0f0f0f,0_3px_0_-0.5px_rgba(255,255,255,0.06),0_5px_0_-1.5px_#0b0b0b,0_6px_0_-1.5px_rgba(255,255,255,0.04),0_14px_24px_rgba(0,0,0,0.45)]"
          )}
          style={{
            opacity: isOpening ? 0 : 1,
            transition: reducedMotion || isOpening ? "none" : LABEL_FADE_IN,
          }}
        />
      </div>
      <motion.div
        className={tw(
          "pointer-events-none absolute inset-0 bg-[color-mix(in_oklab,var(--day-paper),#161616_var(--night-amount))] transition-[filter,background-color] duration-300",
          covered
            ? "[--day-paper:#eaeae6]"
            : "outline-1 outline-[rgb(255_255_255/calc(0.08*var(--night)))] -outline-offset-1 [--day-paper:#fff]",
          shadow === "soft"
            ? "drop-shadow-[0_6px_10px_rgba(0,0,0,0.06)]"
            : "drop-shadow-[0_16px_16px_rgba(0,0,0,0.12)] group-hover:drop-shadow-[0_12px_24px_rgba(0,0,0,0.24)]"
        )}
        data-lamp-contact
        data-lamp-shadow={
          shadow === "soft" ? LAMP_LIFT.flatPaper : LAMP_LIFT.card
        }
        data-paper-surface
        layoutDependency={effectiveLayoutDependency}
        layoutId={reducedMotion || !layoutId ? undefined : layoutId}
        onLayoutAnimationComplete={label ? stopCorrectingLabel : undefined}
        onLayoutAnimationStart={label ? startCorrectingLabel : undefined}
        ref={surfaceRef}
        style={{
          borderRadius: PAPER_CORNER_RADIUS,
          height: size.height,
          width: size.width,
        }}
        transition={SPRING_PRESETS.smooth}
      >
        {label ? (
          <div
            className="absolute top-0 left-0 origin-top-left"
            data-paper-label
            ref={labelRef}
            style={{
              opacity: isOpening ? 0 : 1,
              transition: reducedMotion || isOpening ? "none" : LABEL_FADE_IN,
            }}
          >
            <p className="bg-background2 text-foreground1/60 mx-2 mt-2 mb-1 w-fit rounded-[2px] px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase">
              {label}
            </p>
          </div>
        ) : null}
      </motion.div>
      <motion.div
        className="pointer-events-none absolute"
        data-paper-content
        layoutDependency={effectiveLayoutDependency}
        layoutId={
          reducedMotion || !layoutId
            ? undefined
            : getDocumentContentLayoutId(layoutId)
        }
        style={{
          height: preview.height,
          left: preview.x,
          top: contentTop,
          width: preview.width,
        }}
        transition={SPRING_PRESETS.smooth}
      >
        {/*
         * The preview never fades on its own. Motion crossfades this box with
         * the reader's, and the reader's opaque paper covers it until then, so
         * the two aligned texts read as one. Fading it as well dimmed the text
         * mid-flight.
         */}
        <div
          data-paper-preview
          style={{
            height: previewHeight,
            // The card draws a page taller than what shows: the preview ends
            // here, fading out, wherever the card's own content stops.
            maskImage: `linear-gradient(to bottom, black calc(100% - ${previewFade / preview.scale}px), transparent)`,
            overflow: "hidden",
            transform: `scale(${preview.scale})`,
            transformOrigin: "top left",
            width: size.width,
          }}
        >
          {children}
        </div>
      </motion.div>
      <PaperLighting
        castsShadow
        covered={covered}
        hidden={isOpening}
        kind={stock}
        radius={PAPER_CORNER_RADIUS}
      />
    </div>
  );
}
