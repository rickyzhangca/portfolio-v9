"use no memo";

import { motion } from "framer-motion";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { KEEP_TRANSFORM_ON_MAIN_THREAD } from "@/lib/animation";
import type { SwagLayout } from "@/lib/canvas-layout";
import type { SwagItem } from "@/types/canvas";
import { getSwagAnimation } from "./swag-group-animation";
import type { useSwagFlight } from "./swag-group-flight";
import type { useSwagLabelInteractions } from "./swag-group-label-interactions";
import type { useSwagRipple } from "./swag-group-ripple";
import { SwagImageButton } from "./swag-image";

interface SwagStickerProps {
  applyStickerZ: (element: HTMLElement | null) => void;
  flight: ReturnType<typeof useSwagFlight>;
  index: number;
  isDesktop: boolean;
  isExpanded: boolean;
  labels: ReturnType<typeof useSwagLabelInteractions>;
  labelsReady: boolean;
  layout: SwagLayout;
  retainExpandedSwags: boolean;
  ripple: ReturnType<typeof useSwagRipple>;
  swag: SwagItem;
  visibleBelowFold: ReadonlySet<number>;
}

export function SwagSticker({
  applyStickerZ,
  flight,
  index,
  isDesktop,
  isExpanded,
  labels,
  labelsReady,
  layout,
  retainExpandedSwags,
  ripple,
  swag,
  visibleBelowFold,
}: SwagStickerProps) {
  const offset = flight.getSwagOffset(index);
  const timing = flight.getStickerTiming(index);
  const { animate, initial } = getSwagAnimation({
    expandedScale: layout.expandedScale,
    isExpanded,
    isOpenSettled: ripple.isOpenSettled,
    offset,
    retainExpandedSwags,
    ripple: ripple.hoverRipples?.get(index),
    timing,
  });
  const enableHoverRipple = isExpanded && ripple.isOpenSettled && isDesktop;
  const shouldMountSprite =
    !timing.isFarBelowFold ||
    typeof IntersectionObserver === "undefined" ||
    visibleBelowFold.has(index);
  return (
    <motion.div
      animate={animate}
      className="absolute top-0 left-0 origin-top-left will-change-transform"
      data-lamp-custom-shadow=""
      data-lamp-shadow={LAMP_LIFT.swag}
      data-swag-below-fold={timing.isFarBelowFold ? "" : undefined}
      data-swag-index={index}
      initial={initial}
      onPointerEnter={
        enableHoverRipple ? ripple.handleSwagPointerEnter : undefined
      }
      onPointerLeave={
        enableHoverRipple ? ripple.handleSwagPointerLeave : undefined
      }
      ref={applyStickerZ}
      style={{
        width: layout.itemSize,
        pointerEvents: isExpanded ? "auto" : "none",
      }}
      transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
    >
      {shouldMountSprite ? <LampSprite outline="image" /> : null}
      <SwagImageButton
        {...labels.handlers}
        labelReady={labelsReady}
        swag={swag}
      />
    </motion.div>
  );
}
