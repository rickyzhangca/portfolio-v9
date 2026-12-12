import { motion, useIsPresent } from "framer-motion";
import { useCallback, useState } from "react";
import { SPRING_PRESETS } from "@/lib/animation";
import { tw } from "@/lib/utils";
import type { ReaderShellProps } from "./reader-shell-types";

export function ReaderPaper({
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
