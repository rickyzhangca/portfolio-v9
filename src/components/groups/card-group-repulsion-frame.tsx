"use no memo";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { SPRING_PRESETS } from "@/lib/animation";
import type { Position } from "@/types/canvas";
import { ZERO_REPULSION_OFFSET } from "./card-group-constants";

interface CardRepulsionFrameProps {
  cardId: string;
  children: ReactNode;
  offset?: Position;
  zIndex: number;
}

export function CardRepulsionFrame({
  cardId,
  children,
  offset = ZERO_REPULSION_OFFSET,
  zIndex,
}: CardRepulsionFrameProps) {
  return (
    <motion.div
      animate={{ x: offset.x, y: offset.y }}
      className="absolute top-0 left-0 will-change-transform"
      data-repulsion-card-id={cardId}
      initial={false}
      style={{ zIndex }}
      transition={SPRING_PRESETS.smooth}
    >
      {children}
    </motion.div>
  );
}
