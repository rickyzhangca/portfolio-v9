import { Dialog } from "@base-ui/react/dialog";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "framer-motion";
import { useCallback, useRef } from "react";
import { tw } from "@/lib/utils";
import {
  useReaderBackdropSpread,
  useReaderPresence,
  useReaderReturnSlide,
} from "./reader-shell-hooks";
import {
  ReaderBackdrop,
  ReaderToolbar,
  ReaderViewport,
} from "./reader-shell-parts";
import { useReaderBackgroundPress } from "./reader-shell-press";
import type { ReaderShellProps } from "./reader-shell-types";

export function ReaderShell({
  isOpen,
  onExitComplete,
  ...props
}: ReaderShellProps) {
  return (
    <AnimatePresence onExitComplete={onExitComplete}>
      {isOpen ? <ReaderDialog key="reader" {...props} /> : null}
    </AnimatePresence>
  );
}

function ReaderDialog({
  onClose,
  title,
  children,
  actions,
  backdropExitDelay = 0.12,
  backdropTransition = { duration: 0.32 },
  layoutId,
  className,
  clipDuringLayout = false,
  contentLayoutId,
  paperAspectRatio,
  suppressEscapeFocusRing = false,
}: Omit<ReaderShellProps, "isOpen" | "onExitComplete">) {
  const isPresent = useIsPresent();
  const reducedMotion = useReducedMotion();
  const backdropRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<HTMLDivElement>(null);
  const returnScrollRef = useRef(0);
  useReaderPresence(isPresent, viewportRef);
  // Expand the white sheet smoothly out from the flying paper card to the
  // full viewport on open, and pull it back in from all four screen edges
  // into the shrinking paper on close so the whole screen reads as one sheet.
  useReaderBackdropSpread({
    backdropRef,
    contentLayoutId,
    isPresent,
    reducedMotion,
    viewportRef,
  });
  useReaderReturnSlide(isPresent, documentRef, returnScrollRef);
  const beginClose = useCallback(
    (method: "button" | "keyboard" | "outside_click") => {
      const viewport = viewportRef.current;
      const offset = viewport?.scrollTop ?? 0;
      returnScrollRef.current = reducedMotion ? 0 : offset;
      if (viewport) {
        viewport.scrollTop = 0;
      }
      onClose(method);
    },
    [onClose, reducedMotion]
  );
  const handleOpenChange = useCallback(
    (open: boolean, details: Dialog.Root.ChangeEventDetails) => {
      if (!open && isPresent) {
        let method: "button" | "keyboard" | "outside_click" = "button";
        if (details.reason === "escape-key") {
          details.event.stopPropagation();
          method = "keyboard";
        }
        if (details.reason === "outside-press") {
          method = "outside_click";
        }
        beginClose(method);
      }
    },
    [beginClose, isPresent]
  );
  const {
    cancelBackgroundPress,
    handleBackgroundClick,
    handleBackgroundPointerDown,
    trackBackgroundPress,
  } = useReaderBackgroundPress(contentRef, isPresent, beginClose);
  return (
    // Retain the projection for exit, but release modal isolation immediately.
    <Dialog.Root
      disablePointerDismissal={!isPresent}
      modal={isPresent}
      onOpenChange={handleOpenChange}
      open
    >
      <Dialog.Portal data-no-collapse keepMounted>
        <Dialog.Popup
          aria-modal={isPresent || undefined}
          className={tw(
            "fixed inset-0 z-50 outline-none",
            !contentLayoutId && "bg-white dark:bg-[#161616]"
          )}
          finalFocus={
            suppressEscapeFocusRing
              ? (closeType) => closeType !== "keyboard"
              : undefined
          }
          inert={!isPresent}
          initialFocus={viewportRef}
          render={
            contentLayoutId ? (
              // Only the backdrop fades. Fading the whole dialog multiplied
              // into the paper's own crossfade with the card, so the text
              // dimmed by half mid-flight in both directions.
              <motion.div layoutRoot />
            ) : (
              <motion.div
                animate={{ opacity: 1 }}
                exit={{
                  opacity: 0,
                  transition: {
                    ...(reducedMotion ? { duration: 0 } : backdropTransition),
                    delay: reducedMotion ? 0 : backdropExitDelay,
                  },
                }}
                initial={{ opacity: reducedMotion ? 1 : 0 }}
                layoutRoot
                transition={
                  reducedMotion ? { duration: 0 } : backdropTransition
                }
              />
            )
          }
          style={{ pointerEvents: isPresent ? "auto" : "none" }}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {contentLayoutId ? (
            <ReaderBackdrop
              backdropRef={backdropRef}
              reducedMotion={reducedMotion}
            />
          ) : null}
          <ReaderViewport
            className={className}
            clipDuringLayout={clipDuringLayout}
            contentLayoutId={contentLayoutId}
            contentRef={contentRef}
            documentRef={documentRef}
            isPresent={isPresent}
            layoutId={layoutId}
            onBackgroundClick={handleBackgroundClick}
            onBackgroundPointerCancel={cancelBackgroundPress}
            onBackgroundPointerDown={handleBackgroundPointerDown}
            onBackgroundPointerMove={trackBackgroundPress}
            paperAspectRatio={paperAspectRatio}
            reducedMotion={reducedMotion}
            viewportRef={viewportRef}
          >
            {children}
          </ReaderViewport>
          <ReaderToolbar actions={actions} reducedMotion={reducedMotion} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
