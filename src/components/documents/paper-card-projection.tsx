import { motion, useReducedMotion } from "framer-motion";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { useCanvasSession } from "@/context/canvas-session";
import { SPRING_PRESETS } from "@/lib/animation";
import {
  getDocumentContentLayoutId,
  getDocumentLayoutId,
  getPaperPreviewLayout,
} from "@/lib/document-motion";
import { tw } from "@/lib/utils";
import {
  COMPACT_PAPER_PREVIEW_INSET,
  DOCUMENT_LABEL_BLOCK,
  DOCUMENT_LABEL_OVERLAP,
  LABEL_FADE_IN,
  PAPER_CORNER_RADIUS,
  PREVIEW_BOTTOM,
  PREVIEW_FADE,
  COMPACT_PREVIEW_FADE,
  type PaperCardProjectionProps,
} from "./paper-card-projection-config";
import { usePaperLabelCorrection } from "./paper-card-projection-label";

export { COMPACT_PAPER_PREVIEW_INSET } from "./paper-card-projection-config";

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
  const {
    frameRef,
    labelRef,
    startCorrectingLabel,
    stopCorrectingLabel,
    surfaceRef,
  } = usePaperLabelCorrection();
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
