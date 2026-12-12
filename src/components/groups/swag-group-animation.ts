import type { TargetAndTransition } from "framer-motion";
import { TRANSITIONS } from "@/lib/animation";
import type { SwagPhysicsOffset } from "@/lib/swag-physics";
import {
  BAG_INSIDE_SCALE,
  SWAG_BASE_DELAY_S,
  SWAG_IN_S,
  SWAG_MAX_VISIBLE_ROW,
  SWAG_OPEN_ROW_STEP_S,
  SWAG_OUT_S,
  type useSwagFlight,
} from "./swag-group-flight";

type Flight = ReturnType<typeof useSwagFlight>;

const SWAG_OPEN_MOVE = {
  type: "spring",
  stiffness: 320,
  damping: 34,
  mass: 1,
} as const;
const SWAG_RIPPLE_MOVE = {
  type: "spring",
  stiffness: 320,
  damping: 28,
  mass: 0.85,
} as const;

interface AnimationOptions {
  expandedScale: number;
  isExpanded: boolean;
  isOpenSettled: boolean;
  offset: ReturnType<Flight["getSwagOffset"]>;
  retainExpandedSwags: boolean;
  ripple: SwagPhysicsOffset | undefined;
  timing: ReturnType<Flight["getStickerTiming"]>;
}

export function getSwagAnimation({
  expandedScale,
  isExpanded,
  isOpenSettled,
  offset,
  retainExpandedSwags,
  ripple,
  timing,
}: AnimationOptions) {
  const { closeDelay, isFarBelowFold, openDelay } = timing;
  const insidePose = {
    opacity: 0,
    rotate: offset.inside.rotate,
    scale: BAG_INSIDE_SCALE,
    x: offset.inside.x,
    y: offset.inside.y,
  };
  const initial =
    isExpanded && isFarBelowFold
      ? {
          opacity: 0,
          rotate: offset.fanRotate,
          scale: expandedScale * 0.92,
          x: offset.expandedX,
          y: offset.expandedY,
        }
      : insidePose;
  const expandedX = offset.expandedX + (ripple?.dx ?? 0);
  const expandedY = offset.expandedY + (ripple?.dy ?? 0);
  const expandedRotate = offset.fanRotate + (ripple?.dRotate ?? 0);

  let animate: TargetAndTransition;
  if (isExpanded && (isOpenSettled || isFarBelowFold)) {
    animate = {
      opacity: 1,
      rotate: expandedRotate,
      scale: expandedScale,
      x: expandedX,
      y: expandedY,
      transition: isOpenSettled
        ? {
            opacity: TRANSITIONS.opacity,
            scale: SWAG_RIPPLE_MOVE,
            x: SWAG_RIPPLE_MOVE,
            y: SWAG_RIPPLE_MOVE,
            rotate: SWAG_RIPPLE_MOVE,
          }
        : {
            ...SWAG_OPEN_MOVE,
            delay: openDelay,
            opacity: {
              duration: 0.2,
              ease: "easeOut",
              delay:
                SWAG_BASE_DELAY_S + SWAG_MAX_VISIBLE_ROW * SWAG_OPEN_ROW_STEP_S,
            },
          },
    };
  } else if (isExpanded) {
    const { out } = offset;
    animate = {
      opacity: 1,
      rotate: [null, ...out.rotate.slice(1)],
      scale: [null, ...out.scale.slice(1)],
      x: [null, ...out.x.slice(1)],
      y: [null, ...out.y.slice(1)],
      transition: {
        delay: openDelay,
        duration: SWAG_OUT_S,
        ease: "linear",
        times: out.times,
        opacity: { delay: openDelay, duration: 0.01 },
      },
    };
  } else if (retainExpandedSwags && isFarBelowFold) {
    animate = {
      opacity: 0,
      rotate: offset.fanRotate,
      scale: expandedScale * 0.9,
      x: offset.expandedX,
      y: offset.expandedY,
      transition: { duration: 0.14, ease: "easeOut" },
    };
  } else {
    const { back } = offset;
    animate = {
      opacity: [1, 1, 0],
      rotate: [null, ...back.rotate.slice(1)],
      scale: [null, ...back.scale.slice(1)],
      x: [null, ...back.x.slice(1)],
      y: [null, ...back.y.slice(1)],
      transition: {
        delay: closeDelay,
        duration: SWAG_IN_S,
        ease: "linear",
        times: back.times,
        opacity: {
          delay: closeDelay,
          duration: SWAG_IN_S,
          times: [0, 0.97, 1],
        },
      },
    };
  }
  return { animate, initial };
}
