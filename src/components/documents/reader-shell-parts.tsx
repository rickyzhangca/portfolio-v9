import { Dialog } from "@base-ui/react/dialog";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import type { MouseEvent, PointerEvent, ReactNode, RefObject } from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { SPRING_PRESETS } from "@/lib/animation";
import { tw } from "@/lib/utils";
import { ReaderPaper } from "./reader-shell-paper";
import type { ReaderShellProps } from "./reader-shell-types";
import {
  READER_BACK_BUTTON_CLASS,
  READER_GLASS_MATERIAL,
  READER_TOOLBAR_CLASS,
} from "./reader-toolbar";

export function ReaderBackdrop({
  backdropRef,
  reducedMotion,
}: {
  backdropRef: RefObject<HTMLDivElement | null>;
  reducedMotion: boolean | null;
}) {
  return (
    <motion.div
      animate={{ opacity: 1 }}
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-white dark:bg-[#161616]"
      data-reader-backdrop
      exit={{
        opacity: 0,
        transition: reducedMotion
          ? { duration: 0 }
          : { duration: 0.22, ease: "easeOut" },
      }}
      initial={{ opacity: reducedMotion ? 1 : 0 }}
      ref={backdropRef}
      transition={
        reducedMotion ? { duration: 0 } : { duration: 0.14, ease: "easeOut" }
      }
    />
  );
}

export function ReaderViewport({
  children,
  className,
  clipDuringLayout,
  contentLayoutId,
  contentRef,
  documentRef,
  isPresent,
  layoutId,
  onBackgroundClick,
  onBackgroundPointerCancel,
  onBackgroundPointerDown,
  onBackgroundPointerMove,
  paperAspectRatio,
  reducedMotion,
  viewportRef,
}: Pick<
  ReaderShellProps,
  | "children"
  | "className"
  | "clipDuringLayout"
  | "contentLayoutId"
  | "layoutId"
  | "paperAspectRatio"
> & {
  contentRef: RefObject<HTMLDivElement | null>;
  documentRef: RefObject<HTMLDivElement | null>;
  isPresent: boolean;
  onBackgroundClick: (event: MouseEvent<HTMLDivElement>) => void;
  onBackgroundPointerCancel: () => void;
  onBackgroundPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onBackgroundPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  reducedMotion: boolean | null;
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="absolute inset-0">
      <ScrollArea.Root className="h-full w-full">
        <ScrollArea.Viewport
          className="hide-scrollbar h-full w-full overscroll-contain outline-none"
          data-reader-viewport
          onClick={onBackgroundClick}
          onPointerCancelCapture={onBackgroundPointerCancel}
          onPointerDownCapture={onBackgroundPointerDown}
          onPointerMoveCapture={onBackgroundPointerMove}
          onPointerUpCapture={onBackgroundPointerMove}
          ref={viewportRef}
          render={<motion.div layoutScroll />}
          tabIndex={-1}
        >
          <ScrollArea.Content
            className="min-h-full px-5 pt-12 pb-36"
            ref={contentRef}
          >
            <ReaderPaper
              className={className}
              clipDuringLayout={clipDuringLayout}
              contentLayoutId={contentLayoutId}
              layoutId={layoutId}
              paperAspectRatio={paperAspectRatio}
              reducedMotion={!!reducedMotion}
            >
              <div
                className={tw(
                  "pb-36",
                  clipDuringLayout &&
                    paperAspectRatio &&
                    "absolute top-0 left-0 min-h-full w-full rounded-[3px] dark:bg-[#161616]"
                )}
                data-reader-document
                ref={documentRef}
              >
                {children}
              </div>
            </ReaderPaper>
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        {/* Unmount the custom overlay scrollbar immediately on close so
                  clipping the projected paper never stretches the thumb or leaves
                  a lingering scrollbar on screen. */}
        {isPresent ? (
          <ScrollArea.Scrollbar
            className="pointer-events-auto my-1 mr-0.5 flex w-2.5 touch-none p-0.5 opacity-0 transition-opacity duration-200 select-none data-[hovering]:opacity-100 data-[scrolling]:opacity-100 data-[scrolling]:duration-75"
            data-reader-scrollbar
            orientation="vertical"
          >
            <ScrollArea.Thumb className="bg-foreground1/25 hover:bg-foreground1/45 w-full rounded-full transition-colors" />
          </ScrollArea.Scrollbar>
        ) : null}
      </ScrollArea.Root>
    </div>
  );
}

export function ReaderToolbar({
  actions,
  reducedMotion,
}: {
  actions: ReactNode;
  reducedMotion: boolean | null;
}) {
  return (
    <motion.div
      animate={{ x: "-50%", y: 0 }}
      className={READER_TOOLBAR_CLASS}
      exit={{
        transition: { duration: reducedMotion ? 0 : 0.24 },
        x: "-50%",
        y: "200%",
      }}
      initial={{ x: "-50%", y: reducedMotion ? 0 : "200%" }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { y: { ...SPRING_PRESETS.smooth, delay: 0.16 } }
      }
    >
      <GlassButton
        asChild
        className={READER_BACK_BUTTON_CLASS}
        material={READER_GLASS_MATERIAL}
      >
        <Dialog.Close aria-label="Close reader" type="button">
          <ArrowLeftIcon weight="bold" />
        </Dialog.Close>
      </GlassButton>
      {actions}
    </motion.div>
  );
}
