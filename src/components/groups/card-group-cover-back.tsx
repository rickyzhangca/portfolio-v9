import { type MotionValue, motion } from "framer-motion";
import { FolderBack } from "@/components/lighting/folder-back";
import { SPRING_PRESETS } from "@/lib/animation";
import type { Position } from "@/types/canvas";
import {
  COVER_EDGE_SHADOW,
  COVER_EDGE_SHADOW_INSET,
  COVER_EDGE_SHADOW_MASK,
  COVER_EDGE_SHADOW_WIDTH,
  COVER_PRESS,
  COVER_PRESS_SCALE,
  FOLDER_COVER_COLOR,
  PAPER_SLIDE_DELAY_S,
} from "./card-group-constants";
import type { StackCoverWithSize } from "./card-group-cover";

interface StackCoverBackProps {
  coverOptics: { tabY?: number; tint?: string } | undefined;
  coverPressOrigin: string;
  coverRepulsionOffset: Position;
  coverWithSize: StackCoverWithSize;
  hasOptics: boolean;
  isPanelPressed: boolean;
}

export function StackCoverBack({
  coverOptics,
  coverPressOrigin,
  coverRepulsionOffset,
  coverWithSize,
  hasOptics,
  isPanelPressed,
}: StackCoverBackProps) {
  return (
    <motion.div
      animate={{
        x: coverRepulsionOffset.x,
        y: coverRepulsionOffset.y,
      }}
      className="absolute top-0 left-0 will-change-transform"
      initial={false}
      style={{ zIndex: 0 }}
      transition={SPRING_PRESETS.smooth}
    >
      <motion.div
        animate={{ scale: isPanelPressed ? COVER_PRESS_SCALE : 1 }}
        initial={false}
        style={{ transformOrigin: coverPressOrigin }}
        transition={COVER_PRESS}
      >
        <FolderBack
          color={
            coverWithSize.kind === "folder-cover"
              ? FOLDER_COVER_COLOR
              : coverWithSize.content.board.base
          }
          hasOptics={hasOptics}
          image={
            coverWithSize.kind === "folder-cover"
              ? coverWithSize.content.image
              : undefined
          }
          size={{
            height: coverWithSize.size.height ?? 340,
            width: coverWithSize.size.width ?? 240,
          }}
          tabY={coverOptics?.tabY}
          tint={coverOptics?.tint}
        />
      </motion.div>
    </motion.div>
  );
}

interface StackEdgeShadowProps {
  coverEdgeShift: MotionValue<number>;
  coverRepulsionOffset: Position;
  coverWithSize: StackCoverWithSize;
  isExpanded: boolean;
  isPeeking: boolean;
  zIndex: number;
}

export function StackEdgeShadow({
  coverEdgeShift,
  coverRepulsionOffset,
  coverWithSize,
  isExpanded,
  isPeeking,
  zIndex,
}: StackEdgeShadowProps) {
  return (
    <motion.div
      animate={{
        opacity: isPeeking && !isExpanded ? 1 : 0,
        x: coverRepulsionOffset.x,
        y: coverRepulsionOffset.y,
      }}
      aria-hidden="true"
      className="pointer-events-none absolute"
      data-folder-edge-shadow=""
      initial={false}
      style={{
        height: coverWithSize.size.height ?? 340,
        left: (coverWithSize.size.width ?? 240) - COVER_EDGE_SHADOW_INSET,
        top: 0,
        width: COVER_EDGE_SHADOW_WIDTH,
        zIndex,
      }}
      transition={{
        opacity:
          isPeeking && !isExpanded
            ? { delay: PAPER_SLIDE_DELAY_S, duration: 0.32 }
            : { duration: 0.2 },
        x: SPRING_PRESETS.smooth,
        y: SPRING_PRESETS.smooth,
      }}
    >
      <motion.div
        className="absolute inset-0"
        style={{
          background: COVER_EDGE_SHADOW,
          maskImage: COVER_EDGE_SHADOW_MASK,
          WebkitMaskImage: COVER_EDGE_SHADOW_MASK,
          x: coverEdgeShift,
        }}
      />
    </motion.div>
  );
}
