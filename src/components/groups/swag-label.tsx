import { motion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { GlassCard } from "@/components/liquid-glass/glass-card";
import {
  followGlass,
  type GlassOptics,
} from "@/components/liquid-glass/glass-layer";
import { fitSpan } from "@/lib/fit-span";
import type { Position, SwagItem } from "@/types/canvas";

export interface SwagLabelProps {
  anchor: HTMLButtonElement;
  onClose: () => void;
  /** Cursor viewport coordinates when opened via mouse hover; null for keyboard/touch. */
  pointer: Position | null;
  swag: SwagItem;
}

const CURSOR_OFFSET_PX = 12;
const ANCHOR_GAP_PX = 10;
const EDGE_MARGIN_PX = 16;
const SIDE_FLIP_THRESHOLD_PX = 220;

/**
 * The kit's card with a little less tint (85% white) and a lit rim, so the
 * stickers behind show and bend at the edges without competing with the
 * text. Keep the frost light: bending a heavily frosted (8px) picture smeared
 * it into stripes near the ends. The rim mirrors nothing: the kit retakes
 * that picture of the surroundings only once everything is still, so a
 * tooltip that follows the pointer showed where it had been and then jumped
 * when it stopped. (The kit's own card is unlit, and unlit glass mirrors
 * nothing.)
 */
const TIP_TINT = 0.82;
const TIP_BLUR = 3;
const TIP_OPTICS: GlassOptics = {
  borderAlpha: 0.55,
  borderColor: "#ffffff",
  dispersion: 0.1,
  light: 0.9,
  mirror: 0,
  refraction: 1,
};

const POP_TRANSITION = {
  bounce: 0.24,
  duration: 0.36,
  type: "spring",
} as const;

/**
 * Single shared cursor-following tooltip for Swag stickers (matching MacBook's
 * sticker notes). Tracks mouse movement directly via DOM transforms for 120fps
 * zero-rerender gliding, and anchors cleanly beside the sticker for keyboard
 * focus and touch taps.
 */
export const SwagLabel = ({
  anchor,
  onClose,
  pointer,
  swag,
}: SwagLabelProps) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<Position | null>(pointer);
  const isPointerMode = pointer !== null;
  const [side, setSide] = useState<"left" | "right">(() => {
    if (!pointer || typeof window === "undefined") {
      return "right";
    }
    return window.innerWidth - pointer.x < SIDE_FLIP_THRESHOLD_PX
      ? "left"
      : "right";
  });

  pointerRef.current = pointer;

  const placeAt = useCallback(
    (cursor: Position | null) => {
      const frame = frameRef.current;
      const bubble = bubbleRef.current;
      if (!(frame && bubble)) {
        return;
      }
      const width = bubble.offsetWidth || 160;
      const height = bubble.offsetHeight || 52;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (cursor) {
        const nextSide: "left" | "right" =
          vw - cursor.x <
          Math.max(
            SIDE_FLIP_THRESHOLD_PX,
            width + EDGE_MARGIN_PX + CURSOR_OFFSET_PX
          )
            ? "left"
            : "right";
        setSide((current) => (current === nextSide ? current : nextSide));
        const rawLeft =
          nextSide === "right"
            ? cursor.x + CURSOR_OFFSET_PX
            : cursor.x - CURSOR_OFFSET_PX - width;
        const rawTop = cursor.y + CURSOR_OFFSET_PX;
        const left = fitSpan(rawLeft, width, vw, EDGE_MARGIN_PX);
        const top = fitSpan(rawTop, height, vh, EDGE_MARGIN_PX);
        frame.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        // The glass bends what is behind it: it measures again as it moves.
        followGlass(frame);
        return;
      }

      const rect = anchor.getBoundingClientRect();
      const centeredLeft = rect.left + rect.width / 2 - width / 2;
      const left = fitSpan(centeredLeft, width, vw, EDGE_MARGIN_PX);
      const aboveTop = rect.top - ANCHOR_GAP_PX - height;
      const belowTop = rect.bottom + ANCHOR_GAP_PX;
      const rawTop = aboveTop >= EDGE_MARGIN_PX ? aboveTop : belowTop;
      const top = fitSpan(rawTop, height, vh, EDGE_MARGIN_PX);
      frame.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      followGlass(frame);
    },
    [anchor]
  );

  // Position synchronously before paint so the bubble never jumps from (0, 0).
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when label text or pointer changes
  useLayoutEffect(() => {
    placeAt(pointerRef.current);
  }, [anchor, placeAt, pointer, swag.caption, swag.label]);

  useEffect(() => {
    if (!isPointerMode) {
      return;
    }
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const next = { x: event.clientX, y: event.clientY };
      pointerRef.current = next;
      placeAt(next);
    };
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [isPointerMode, placeAt]);

  useEffect(() => {
    const closeOnOutsideTap = (event: PointerEvent) => {
      if (
        event.pointerType !== "mouse" &&
        event.target instanceof Node &&
        !anchor.contains(event.target)
      ) {
        onClose();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("pointerdown", closeOnOutsideTap, true);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOnOutsideTap, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [anchor, onClose]);

  if (typeof document === "undefined") {
    return null;
  }

  // The glass takes one radius for every corner, so the bubble no longer
  // points at the cursor with a sharp corner; it grows from that side.
  let transformOrigin = "50% 100%";
  if (isPointerMode) {
    transformOrigin =
      side === "right" ? "-12px -12px" : "calc(100% + 12px) -12px";
  }

  return createPortal(
    <div
      className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform"
      ref={frameRef}
    >
      <motion.div
        animate={{ opacity: 1, scale: 1 }}
        className="w-max max-w-[calc(100vw-2rem)]"
        data-slot="tooltip-popup"
        initial={{ opacity: 0, scale: 0.84 }}
        ref={bubbleRef}
        role="tooltip"
        style={{ transformOrigin }}
        transition={POP_TRANSITION}
      >
        {/* Text follows the glass's tone, light or dark behind it. */}
        <GlassCard
          blur={TIP_BLUR}
          className="relative rounded-[20px] px-4 py-2.5 text-center text-balance"
          optics={TIP_OPTICS}
          tint={TIP_TINT}
        >
          <p>{swag.label}</p>
          {swag.caption ? (
            <p className="text-sm opacity-65">{swag.caption}</p>
          ) : null}
        </GlassCard>
      </motion.div>
    </div>,
    document.body
  );
};
