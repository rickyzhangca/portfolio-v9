import { useEffect, useRef, useState } from "react";
import type { FunProjectItem, FunProjectKeycap } from "@/cards/registry";
import type { IconLiftEffect } from "@/lib/magnetic-lift";
import { wakeLamp } from "./desk-lamp";
import { startLitKeycaps } from "./lit-keycaps-run";
import { SHADOW_MARGIN } from "./lit-keycaps-layout";

interface LitKeycapsProps {
  /** The icons, in the order the DOM lays them out. */
  items: readonly FunProjectItem[];
  /** How the pointer lifts each icon, by index; y is negative, up. */
  lifts: ReadonlyMap<number, IconLiftEffect>;
  /** Loads the caps by title; the lit caps draw once every icon has one. */
  loadCaps: () => Promise<Readonly<Record<string, FunProjectKeycap>>>;
  onReady: () => void;
  /**
   * How far icon `index` has popped onto the card, read every frame: the
   * caps grow in with the icons, so a card that rises lit never shows the
   * pictures first. Absent, every cap is in place.
   */
  popAt?: (index: number) => number;
  /** Index of the keycap currently held down by the pointer, if any. */
  pressedIndex?: number | null;
  /** When true (e.g. desk hidden behind Sky), snap lift/press cleanly to rest so caps never drop on return. */
  resetToRest?: boolean;
}

const fullyPopped = () => 1;

/**
 * Draws the fun-project icons with WebGPU as plastic keycaps printed with
 * their icons, catching the lamp and shading the desk and each other as the
 * pointer lifts them. The DOM icons stay for layout, clicks and alt text.
 */
export const LitKeycaps = ({
  items,
  lifts,
  loadCaps,
  onReady,
  popAt = fullyPopped,
  pressedIndex = null,
  resetToRest = false,
}: LitKeycapsProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);
  const [caps, setCaps] = useState<readonly FunProjectKeycap[] | null>(null);
  const [isReady, setReady] = useState(false);
  // Read every frame by the drawing loop.
  const liftsRef = useRef(lifts);
  const popAtRef = useRef(popAt);
  const pressedIndexRef = useRef<number | null>(pressedIndex);
  const resetPendingRef = useRef<boolean>(false);
  const renderRestNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    liftsRef.current = lifts;
    wakeLamp();
  }, [lifts]);

  useEffect(() => {
    popAtRef.current = popAt;
    wakeLamp();
  }, [popAt]);

  useEffect(() => {
    pressedIndexRef.current = pressedIndex;
    wakeLamp();
  }, [pressedIndex]);

  useEffect(() => {
    if (resetToRest) {
      resetPendingRef.current = true;
      renderRestNowRef.current?.();
    }
  }, [resetToRest]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let isCurrent = true;
    loadCaps()
      .then((table) => {
        const found = items.map((item) => table[item.title]);
        // An icon without a cap keeps every icon's picture.
        if (
          isCurrent &&
          found.every((cap): cap is FunProjectKeycap => cap !== undefined)
        ) {
          setCaps(found);
        }
      })
      .catch((error: unknown) => {
        console.warn("Keycaps unavailable", error);
      });
    return () => {
      isCurrent = false;
    };
  }, [items, loadCaps]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(caps && canvas && element)) {
      return;
    }
    return startLitKeycaps({
      canvas,
      caps,
      element,
      liftsRef,
      onReadyRef,
      popAtRef,
      pressedIndexRef,
      renderRestNowRef,
      resetPendingRef,
      setReady,
    });
  }, [caps]);

  return (
    <canvas
      className="pointer-events-none absolute transition-opacity duration-300"
      ref={canvasRef}
      style={{
        height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
        left: -SHADOW_MARGIN,
        opacity: isReady ? 1 : 0,
        top: -SHADOW_MARGIN,
        width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
