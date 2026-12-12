import { motion } from "framer-motion";
import type { Ref } from "react";
import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import type { FunProjectCardContent } from "@/cards/registry";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LAMP_SHEEN_GRADIENT } from "@/components/lighting/lamp-sheen";
import { useItemEntrance } from "@/context/canvas-entrance";
import { useCanvasSession } from "@/context/canvas-session";
import { SPRING_PRESETS } from "@/lib/animation";
import { tw } from "@/lib/utils";
import { getShadowStyle } from "./fun-project-helpers";
import { useKeycapInteraction } from "./fun-project-keycap-interaction";
import { useKeycapLit } from "./fun-project-keycap-lit";

// Loaded only when the desk lamp is switched on, outside the first view's JS.
const LitKeycaps = lazy(() =>
  import("@/components/lighting/lit-keycaps").then((module) => ({
    default: module.LitKeycaps,
  }))
);

export interface FunProjectCardProps {
  content: FunProjectCardContent;
  isExpanded?: boolean;
  isFocused?: boolean;
  onMeasure?: (height: number) => void;
  onSelectProject?: (
    index: number,
    origin: { x: number; y: number },
    keycapRect: DOMRect,
    trigger: HTMLElement
  ) => void;
  onWarmProjects?: () => void;
}

export const FunProjectCard = ({
  content,
  isExpanded: _isExpanded = false,
  isFocused: _isFocused = false,
  onMeasure,
  onSelectProject,
  onWarmProjects,
  ref,
}: FunProjectCardProps & { ref?: Ref<HTMLDivElement> }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const { mossWorldOpen } = useCanvasSession();
  const {
    clearPressed,
    getIconRef,
    handlePointerLeave,
    handlePointerMove,
    handleTilePointerDown,
    handleTilePointerLeave,
    handleTilePointerUp,
    popAt,
    liftEffects,
    pressedIndex,
  } = useKeycapInteraction(onSelectProject, mossWorldOpen);
  // Under the lamp the icons become keycaps drawn with WebGPU, which pop
  // onto the card with them. Until the caps are drawn, or without WebGPU,
  // each icon casts its own shadow, as high as it is lifted, and catches the
  // lamp's glint.
  const { handleLitReady, isLampOn, isLit } = useKeycapLit(cardRef);

  const entrance = useItemEntrance();
  // Keycaps sit directly on the desk without a backing card, so pop them in
  // as soon as the entrance wave reaches this row instead of waiting +340ms.
  const iconsDelay = entrance.delayMs / 1000;

  const handleMeasure = useCallback(() => {
    if (cardRef.current && onMeasure) {
      const height = cardRef.current.offsetHeight;
      onMeasure(height);
    }
  }, [onMeasure]);

  useEffect(() => {
    handleMeasure();
  }, [handleMeasure]);

  const setCardRef = useCallback(
    (el: HTMLDivElement | null) => {
      cardRef.current = el;
      if (typeof ref === "function") {
        ref(el);
      } else if (ref) {
        ref.current = el;
      }
    },
    [ref]
  );

  return (
    <div
      className="relative flex flex-wrap justify-center gap-2"
      onPointerEnter={onWarmProjects}
      onPointerLeave={handlePointerLeave}
      onPointerMove={handlePointerMove}
      ref={setCardRef}
    >
      {content.items.map((item, index) => {
        const effect = liftEffects.get(index);
        const isPressed = pressedIndex === index;
        const y = isPressed && !isLit ? 0.8 : (effect?.y ?? 0);
        const shadowIntensity =
          isPressed && !isLit ? 0 : (effect?.shadowIntensity ?? 0);
        const shadow = getShadowStyle(shadowIntensity);

        return (
          <motion.div
            // Icons pop onto the card once it has landed.
            animate={entrance.started ? { scale: 1, opacity: 1 } : undefined}
            className="w-[calc((100%_-_2rem)/5)]"
            data-keycap-index={index}
            data-lamp-shadow={
              isLampOn && !isLit ? Math.max(0, LAMP_LIFT.keycap - y) : undefined
            }
            initial={{ scale: 0, opacity: 0 }}
            key={item.title}
            onPointerCancel={clearPressed}
            onPointerDown={handleTilePointerDown}
            onPointerLeave={handleTilePointerLeave}
            onPointerUp={handleTilePointerUp}
            ref={getIconRef(index)}
            transition={{
              ...SPRING_PRESETS.quick,
              delay: iconsDelay + index * 0.024,
            }}
          >
            <motion.div
              animate={{ y }}
              className="relative isolate"
              initial={false}
              style={isLampOn ? undefined : { filter: shadow }}
              transition={SPRING_PRESETS.quick}
            >
              {/* biome-ignore lint/correctness/useImageSize: auto sizes */}
              <img
                alt={item.title}
                className={tw(
                  "h-full w-full object-cover transition-opacity duration-300",
                  isLit && "opacity-0"
                )}
                data-keycap=""
                src={item.icon}
              />
              {isLampOn && !isLit ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  data-lamp-sheen=""
                  style={{
                    backgroundImage: LAMP_SHEEN_GRADIENT,
                    // The icon's own shape, at its width: the box below it
                    // holds the line's descender gap.
                    maskImage: `url(${item.icon})`,
                    maskPosition: "top",
                    maskRepeat: "no-repeat",
                    maskSize: "100% auto",
                  }}
                />
              ) : null}
            </motion.div>
          </motion.div>
        );
      })}
      {isLampOn && content.loadKeycaps ? (
        <Suspense fallback={null}>
          <LitKeycaps
            items={content.items}
            lifts={liftEffects}
            loadCaps={content.loadKeycaps}
            onReady={handleLitReady}
            popAt={popAt}
            pressedIndex={pressedIndex}
            resetToRest={Boolean(mossWorldOpen)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

FunProjectCard.displayName = "FunProjectCard";
