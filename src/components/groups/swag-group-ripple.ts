"use no memo";

import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  SwagHoverRippleOptions,
  SwagPhysicsOffset,
  SwagPoint,
} from "@/lib/swag-physics";

/** After the last sticker lands (delay up to ~0.32s plus a 0.62s flight). */
const SWAG_OPEN_SETTLE_MS = 1000;
type ComputeHoverRipple = (
  positions: readonly SwagPoint[],
  hoveredIndex: number | null,
  options?: SwagHoverRippleOptions
) => Map<number, SwagPhysicsOffset>;

const loadSwagPhysics = () =>
  import("@/lib/swag-physics").then((module) => module.computeHoverRipple);

export function useSwagRipple(
  isExpanded: boolean,
  isDesktop: boolean,
  physicsReady: boolean,
  expandedPositions: Array<{ rotate: number; x: number; y: number }>
) {
  const [computeRipple, setComputeRipple] = useState<ComputeHoverRipple | null>(
    null
  );
  useEffect(() => {
    if (!(physicsReady && isDesktop) || computeRipple !== null) {
      return;
    }
    let active = true;
    loadSwagPhysics().then((fn) => {
      if (active) {
        setComputeRipple(() => fn);
      }
    });
    return () => {
      active = false;
    };
  }, [computeRipple, isDesktop, physicsReady]);

  const [isOpenSettled, setIsOpenSettled] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  if (!isExpanded && hoveredIndex !== null) {
    setHoveredIndex(null);
  }
  if (!isExpanded && isOpenSettled) {
    setIsOpenSettled(false);
  }
  useEffect(() => {
    if (!(isExpanded && isDesktop)) {
      return;
    }
    const timer = setTimeout(() => setIsOpenSettled(true), SWAG_OPEN_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isDesktop, isExpanded]);

  const hoverRipples = useMemo(() => {
    if (
      !(isExpanded && isOpenSettled && isDesktop) ||
      hoveredIndex === null ||
      computeRipple === null
    ) {
      return null;
    }
    return computeRipple(expandedPositions, hoveredIndex);
  }, [
    computeRipple,
    expandedPositions,
    hoveredIndex,
    isDesktop,
    isExpanded,
    isOpenSettled,
  ]);

  const handleSwagPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const rawIndex = event.currentTarget.dataset.swagIndex;
      if (rawIndex === undefined) {
        return;
      }
      const parsed = Number(rawIndex);
      if (Number.isInteger(parsed)) {
        setHoveredIndex(parsed);
      }
    },
    []
  );
  const handleSwagPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const rawIndex = event.currentTarget.dataset.swagIndex;
      if (rawIndex === undefined) {
        return;
      }
      const parsed = Number(rawIndex);
      setHoveredIndex((current) => (current === parsed ? null : current));
    },
    []
  );
  return {
    handleSwagPointerEnter,
    handleSwagPointerLeave,
    hoverRipples,
    isOpenSettled,
  };
}
