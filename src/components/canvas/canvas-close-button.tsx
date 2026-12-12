import { XIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * The Close pill ignores clicks this soon after it appears: the tap that
 * opened a folder low on the screen is replayed as a click where the pill
 * now sits, and closed the folder 13ms after it opened.
 */
const CLOSE_GHOST_CLICK_MS = 350;

/** Ignores the replayed tap that opened the item the Close pill now covers. */
export const useCloseButton = (
  showCloseButton: boolean,
  closeActive: () => void
) => {
  const closeShownAtRef = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (showCloseButton) {
      closeShownAtRef.current = performance.now();
    }
  }, [showCloseButton]);
  const handleCloseClick = useCallback(() => {
    if (performance.now() - closeShownAtRef.current < CLOSE_GHOST_CLICK_MS) {
      return;
    }
    closeActive();
  }, [closeActive]);
  return handleCloseClick;
};

/** The phone's Close pill, shown while a stack or the focused laptop is open. */
export const renderCloseButton = (
  showCloseButton: boolean,
  onClick: () => void
) => (
  <AnimatePresence>
    {showCloseButton ? (
      <motion.div
        animate={{ opacity: 1, y: 0 }}
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center"
        exit={{ opacity: 0, y: 16 }}
        initial={{ opacity: 0, y: 16 }}
        key="close"
      >
        <button
          className="active:bg-foreground1 pointer-events-auto flex items-center gap-2 rounded-full bg-[color-mix(in_oklab,rgb(38_37_31/0.8),rgb(26_32_44/0.9)_var(--night-amount))] px-5 py-3.5 font-medium text-[color-mix(in_oklab,#fff,#eaeef5_var(--night-amount))] shadow-lg ring-1 ring-[rgb(255_255_255/calc(0.15*var(--night)))] backdrop-blur"
          data-no-collapse
          onClick={onClick}
          type="button"
        >
          <XIcon size={16} weight="bold" />
          Close
        </button>
      </motion.div>
    ) : null}
  </AnimatePresence>
);
