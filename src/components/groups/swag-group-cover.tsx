"use no memo";

import { motion } from "framer-motion";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RenderCard } from "@/cards/render-card";
import { SwagBagContext } from "@/cards/swag-cover/swag-bag-context";
import { useTogglePress } from "@/hooks/use-toggle-press";
import { BAG_BACK_OVERHANG, BAG_BACK_STRIP, BAG_WIDTH } from "@/lib/swag-bag";
import type { CanvasSwagStackItem } from "@/types/canvas";

const PEEK_COOLDOWN_MS = 700;

export function useSwagCover(
  item: CanvasSwagStackItem,
  isExpanded: boolean,
  onToggleExpanded: () => void,
  onCardHeightMeasured?: (cardId: string, height: number) => void
) {
  const [measuredHeight, setMeasuredHeight] = useState<number | undefined>(
    item.cover.size.height
  );
  const [isPeeking, setIsPeeking] = useState(false);
  if (isExpanded && isPeeking) {
    setIsPeeking(false);
  }
  const lastToggleRef = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: stamps each toggle.
  useEffect(() => {
    lastToggleRef.current = performance.now();
  }, [isExpanded]);
  const handleBagPointerMove = useCallback(
    (event: ReactPointerEvent) => {
      if (
        event.pointerType !== "mouse" ||
        isExpanded ||
        performance.now() - lastToggleRef.current < PEEK_COOLDOWN_MS
      ) {
        return;
      }
      setIsPeeking(true);
    },
    [isExpanded]
  );
  const handleBagPointerLeave = useCallback(() => {
    setIsPeeking(false);
  }, []);
  const cardWithSize = useMemo(
    () => ({
      ...item.cover,
      size: {
        ...item.cover.size,
        height: measuredHeight ?? item.cover.size.height,
      },
    }),
    [item.cover, measuredHeight]
  );
  const coverWidth = cardWithSize.size.width ?? 240;
  const [backCanvas, setBackCanvas] = useState<HTMLCanvasElement | null>(null);
  const bagState = useMemo(
    () => ({ backCanvas, isExpanded, isPeeking, swags: item.swags }),
    [backCanvas, isExpanded, isPeeking, item.swags]
  );
  const handleCardMeasure = useCallback(
    (height: number) => {
      if (measuredHeight !== height) {
        setMeasuredHeight(height);
        onCardHeightMeasured?.(item.cover.id, height);
      }
    },
    [measuredHeight, onCardHeightMeasured, item.cover.id]
  );
  const togglePress = useTogglePress(onToggleExpanded);
  return {
    coverWidth,
    element: (
      <>
        <canvas
          aria-hidden
          className="pointer-events-none absolute left-0"
          ref={setBackCanvas}
          style={{
            height:
              ((BAG_BACK_OVERHANG + BAG_BACK_STRIP) * coverWidth) / BAG_WIDTH,
            top: (-BAG_BACK_OVERHANG * coverWidth) / BAG_WIDTH,
            width: coverWidth,
            zIndex: 0,
          }}
        />
        <motion.div
          animate={{
            opacity: 1,
            scale: 1,
            rotate: 0,
          }}
          aria-expanded={isExpanded}
          aria-label="Toggle swag collection"
          className="absolute top-0 left-0"
          initial={false}
          {...togglePress}
          onPointerLeave={handleBagPointerLeave}
          onPointerMove={handleBagPointerMove}
          role="button"
          style={{
            pointerEvents: "auto",
            zIndex: item.swags.length + 1,
          }}
          tabIndex={0}
        >
          <SwagBagContext.Provider value={bagState}>
            <RenderCard
              card={cardWithSize}
              isExpanded={isExpanded}
              onMeasure={handleCardMeasure}
            />
          </SwagBagContext.Provider>
        </motion.div>
      </>
    ),
  };
}
