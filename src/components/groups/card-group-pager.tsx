"use no memo";

import { motion } from "framer-motion";
import { useCallback } from "react";
import { SPRING_PRESETS } from "@/lib/animation";
import type { Position } from "@/types/canvas";

interface StackPagerProps {
  coverRepulsionOffset: Position;
  onPageChange?: (page: number) => void;
  page: number;
  pageCount: number;
  position: { left: number; top: number };
}

export function StackPager({
  coverRepulsionOffset,
  onPageChange,
  page,
  pageCount,
  position,
}: StackPagerProps) {
  const handlePrevious = useCallback(
    () => onPageChange?.(page - 1),
    [onPageChange, page]
  );
  const handleNext = useCallback(
    () => onPageChange?.(page + 1),
    [onPageChange, page]
  );
  return (
    <motion.nav
      animate={{ x: coverRepulsionOffset.x, y: coverRepulsionOffset.y }}
      aria-label="Folder pages"
      className="no-drag no-pan absolute flex items-center gap-3 rounded-full bg-[color-mix(in_oklab,#fff,#161b26_var(--night-amount))] px-4 py-2 text-sm shadow-lg"
      initial={false}
      // The compact layout hides the cover, so the pager sits under the cards.
      style={position}
      transition={SPRING_PRESETS.smooth}
    >
      <button
        aria-label="Previous articles"
        className="cursor-pointer disabled:opacity-30"
        disabled={page === 0}
        onClick={handlePrevious}
        type="button"
      >
        ←
      </button>
      <span>
        {page + 1} / {pageCount}
      </span>
      <button
        aria-label="Next articles"
        className="cursor-pointer disabled:opacity-30"
        disabled={page >= pageCount - 1}
        onClick={handleNext}
        type="button"
      >
        →
      </button>
    </motion.nav>
  );
}
