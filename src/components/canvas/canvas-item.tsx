import { motion } from "framer-motion";
import { type CSSProperties, memo } from "react";
import { ItemEntranceContext } from "@/context/canvas-entrance";
import { getEntranceOrigin } from "@/lib/canvas-entrance";
import {
  CanvasItemContent,
  type CanvasItemRendererProps,
} from "./canvas-item-content";

const READER_DIM_TRANSITION = {
  duration: 0.22,
  ease: [0.33, 1, 0.68, 1],
} as const;

const CanvasItemRendererComponent = (props: CanvasItemRendererProps) => {
  const {
    dimmed = false,
    entranceDelay = 0,
    entranceStarted = true,
    item,
    itemIndex,
  } = props;
  const origin = getEntranceOrigin(item);
  return (
    // The entrance moves this wrapper, never the item, so it composes with
    // the item's own drag, repulsion and focus transforms.
    <div
      className="canvas-entrance-item"
      style={
        {
          "--entrance-delay": `${entranceDelay}ms`,
          // Neighbours lean opposite ways, like cards dealt by hand.
          "--entrance-tilt": itemIndex % 2 === 0 ? "-1.5deg" : "1.5deg",
          transformOrigin: `${origin.x}px ${origin.y}px`,
          zIndex: item.zIndex,
        } as CSSProperties
      }
    >
      <motion.div
        animate={{ opacity: dimmed ? 0.22 : 1 }}
        initial={false}
        transition={READER_DIM_TRANSITION}
      >
        <ItemEntranceContext.Provider
          value={{ delayMs: entranceDelay, started: entranceStarted }}
        >
          <CanvasItemContent {...props} />
        </ItemEntranceContext.Provider>
      </motion.div>
    </div>
  );
};

export const CanvasItemRenderer = memo(CanvasItemRendererComponent);
