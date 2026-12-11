import { Dialog } from "@base-ui/react/dialog";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import {
  AnimatePresence,
  animate,
  cancelFrame,
  frame,
  motion,
  type Transition,
  useIsPresent,
  useReducedMotion,
} from "framer-motion";
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { SPRING_PRESETS } from "@/lib/animation";
import { tw } from "@/lib/utils";
import {
  READER_BACK_BUTTON_CLASS,
  READER_GLASS_MATERIAL,
  READER_TOOLBAR_CLASS,
} from "./reader-toolbar";

/**
 * Closing from further down than this, the reader text fades out while the
 * page slides back, done before the paper crossfades with the card (about a
 * tenth of a second in). A nudge this small slides home in time.
 */
const RETURN_FADE_MIN_SCROLL = 16;
const RETURN_FADE = { duration: 0.1, ease: "easeOut" } as const;

interface ReaderShellProps {
  actions?: ReactNode;
  backdropExitDelay?: number;
  backdropTransition?: Transition;
  children: ReactNode;
  className?: string;
  clipDuringLayout?: boolean;
  contentLayoutId?: string;
  isOpen: boolean;
  layoutId?: string;
  onClose: (method?: "button" | "keyboard" | "outside_click") => void;
  onExitComplete?: () => void;
  paperAspectRatio?: number;
  /** Escape returns focus without Base UI forcing a visible focus ring. */
  suppressEscapeFocusRing?: boolean;
  title: string;
}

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
  const backgroundPressRef = useRef<{ x: number; y: number } | null>(null);
  const spreadRef = useRef(reducedMotion ? 1 : 0);
  const returnScrollRef = useRef(0);
  const wasPresentRef = useRef(isPresent);
  useLayoutEffect(() => {
    // A canceled exit reuses the open dialog, so Base UI's initialFocus won't rerun.
    if (isPresent && !wasPresentRef.current) {
      viewportRef.current?.focus({ preventScroll: true });
    }
    wasPresentRef.current = isPresent;
  }, [isPresent]);
  // Expand the white sheet smoothly out from the flying paper card to the
  // full viewport on open, and pull it back in from all four screen edges
  // into the shrinking paper on close so the whole screen reads as one sheet.
  useLayoutEffect(() => {
    const backdrop = backdropRef.current;
    if (!(backdrop && contentLayoutId)) {
      return;
    }
    if (reducedMotion) {
      spreadRef.current = isPresent ? 1 : 0;
      backdrop.style.clipPath = "";
      return;
    }
    const writeClip = () => {
      const surface = viewportRef.current?.querySelector<HTMLElement>(
        "[data-paper-surface]"
      );
      const spread = Math.max(0, Math.min(1, spreadRef.current));
      if (!surface || spread >= 0.998) {
        backdrop.style.clipPath = "";
        return;
      }
      const rect = surface.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) {
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const stay = 1 - spread;
      const top = Math.max(0, rect.top * stay);
      const right = Math.max(0, (vw - rect.right) * stay);
      const bottom = Math.max(0, (vh - rect.bottom) * stay);
      const left = Math.max(0, rect.left * stay);
      const radius = 3 * stay;
      backdrop.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${radius.toFixed(1)}px)`;
    };
    const syncFrame = () => {
      writeClip();
    };
    frame.postRender(syncFrame, true);
    const controls = animate(
      spreadRef.current,
      isPresent ? 1 : 0,
      isPresent
        ? {
            ...SPRING_PRESETS.smooth,
            onComplete: () => {
              spreadRef.current = 1;
              cancelFrame(syncFrame);
              backdrop.style.clipPath = "";
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
        : {
            duration: 0.2,
            ease: [0.32, 0, 0.2, 1],
            onComplete: () => {
              spreadRef.current = 0;
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
    );
    return () => {
      controls.stop();
      cancelFrame(syncFrame);
    };
  }, [contentLayoutId, isPresent, reducedMotion]);
  useLayoutEffect(() => {
    const documentElement = documentRef.current;
    const offset = returnScrollRef.current;
    if (!documentElement || isPresent || offset <= 0) {
      return;
    }
    // The viewport is already at the top for the projection measurement.
    // Slide the page down from the scrolled position on the same spring.
    documentElement.style.transform = `translateY(${-offset}px)`;
    const controls = animate(offset, 0, {
      ...SPRING_PRESETS.smooth,
      onUpdate: (value) => {
        documentElement.style.transform =
          value <= 0.5 ? "" : `translateY(${-value}px)`;
      },
    });
    // The card shows the top of the page, so text still sliding down would
    // cross it as a second copy. Clear it before the paper starts to fade.
    const fade =
      offset > RETURN_FADE_MIN_SCROLL
        ? animate(1, 0, {
            ...RETURN_FADE,
            onUpdate: (value) => {
              documentElement.style.opacity = String(value);
            },
          })
        : null;
    return () => {
      controls.stop();
      fade?.stop();
      documentElement.style.transform = "";
      documentElement.style.opacity = "";
    };
  }, [isPresent]);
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
  const handleBackgroundPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      backgroundPressRef.current =
        event.button === 0 &&
        (event.target === event.currentTarget ||
          event.target === contentRef.current)
          ? { x: event.clientX, y: event.clientY }
          : null;
    },
    []
  );
  const cancelBackgroundPress = useCallback(() => {
    backgroundPressRef.current = null;
  }, []);
  const trackBackgroundPress = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const press = backgroundPressRef.current;
      if (
        press &&
        ((event.target !== event.currentTarget &&
          event.target !== contentRef.current) ||
          Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6)
      ) {
        backgroundPressRef.current = null;
      }
    },
    []
  );
  const handleBackgroundClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const press = backgroundPressRef.current;
      backgroundPressRef.current = null;
      const isBackdropTarget =
        event.target === event.currentTarget ||
        event.target === contentRef.current;
      if (
        isPresent &&
        isBackdropTarget &&
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6
      ) {
        beginClose("outside_click");
      }
    },
    [beginClose, isPresent]
  );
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
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.14, ease: "easeOut" }
              }
            />
          ) : null}
          <div className="absolute inset-0">
            <ScrollArea.Root className="h-full w-full">
              <ScrollArea.Viewport
                className="hide-scrollbar h-full w-full overscroll-contain outline-none"
                data-reader-viewport
                onClick={handleBackgroundClick}
                onPointerCancelCapture={cancelBackgroundPress}
                onPointerDownCapture={handleBackgroundPointerDown}
                onPointerMoveCapture={trackBackgroundPress}
                onPointerUpCapture={trackBackgroundPress}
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
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ReaderPaper({
  children,
  className,
  clipDuringLayout,
  contentLayoutId,
  layoutId,
  paperAspectRatio,
  reducedMotion,
}: Pick<
  ReaderShellProps,
  | "children"
  | "className"
  | "clipDuringLayout"
  | "contentLayoutId"
  | "layoutId"
  | "paperAspectRatio"
> & { reducedMotion: boolean }) {
  const isPresent = useIsPresent();
  const [isAnimating, setAnimating] = useState(false);
  const startAnimation = useCallback(() => {
    if (clipDuringLayout) {
      setAnimating(true);
    }
  }, [clipDuringLayout]);
  const finishAnimation = useCallback(() => setAnimating(false), []);
  if (contentLayoutId) {
    return (
      <ReaderProjectedPaper
        className={className}
        contentLayoutId={contentLayoutId}
        layoutId={layoutId}
        paperAspectRatio={paperAspectRatio}
        reducedMotion={reducedMotion}
      >
        {children}
      </ReaderProjectedPaper>
    );
  }

  return (
    <motion.div
      className={tw(
        "relative mx-auto w-full max-w-210 rounded-[3px] bg-white dark:bg-[#161616]",
        clipDuringLayout && (isAnimating || !isPresent) && "overflow-hidden",
        className
      )}
      data-paper-surface
      layoutId={reducedMotion ? undefined : layoutId}
      onLayoutAnimationComplete={finishAnimation}
      onLayoutAnimationStart={startAnimation}
      // Keep long content inside the card's proportions during projection.
      style={{
        aspectRatio: clipDuringLayout ? paperAspectRatio : undefined,
        borderRadius: clipDuringLayout ? 3 : undefined,
        height:
          !clipDuringLayout && paperAspectRatio
            ? `calc(min(840px, 100vw - 40px) / ${paperAspectRatio})`
            : undefined,
      }}
      transition={reducedMotion ? { duration: 0 } : SPRING_PRESETS.smooth}
    >
      {children}
    </motion.div>
  );
}

function ReaderProjectedPaper({
  children,
  className,
  contentLayoutId,
  layoutId,
  paperAspectRatio,
  reducedMotion,
}: Pick<
  ReaderShellProps,
  "children" | "className" | "contentLayoutId" | "layoutId" | "paperAspectRatio"
> & { reducedMotion: boolean }) {
  const isPresent = useIsPresent();
  const transition = reducedMotion ? { duration: 0 } : SPRING_PRESETS.smooth;
  return (
    <div
      className={tw("relative mx-auto w-full max-w-210", className)}
      data-paper-frame
      style={{ aspectRatio: paperAspectRatio }}
    >
      <motion.div
        className="absolute inset-0 bg-white dark:bg-[#161616]"
        data-paper-surface
        layoutId={reducedMotion ? undefined : layoutId}
        style={{ aspectRatio: paperAspectRatio, borderRadius: 3 }}
        transition={transition}
      />
      <motion.div
        className={tw("relative w-full", !isPresent && "overflow-hidden")}
        data-paper-content
        layoutId={reducedMotion ? undefined : contentLayoutId}
        style={{ aspectRatio: paperAspectRatio }}
        transition={transition}
      >
        {children}
      </motion.div>
    </div>
  );
}
