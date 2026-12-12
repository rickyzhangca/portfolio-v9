"use no memo";

import { motion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef } from "react";
import type { ReactZoomPanPinchRef } from "react-zoom-pan-pinch";
import { syncLampTransform } from "@/components/lighting/desk-lamp";
import type { useCanvasViewport } from "@/hooks/use-canvas-viewport";
import type { LightingMode } from "@/lib/lamp-config";
import type { CanvasItem, ViewportState } from "@/types/canvas";

/** Subtle dark peripheral lens vignetting only (zero milky frosted-glass tint). */
const DOF_VIGNETTE_LIT =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(0, 0, 0, 0) 40%, rgba(10, 14, 24, 0.2) 100%)";
const DOF_VIGNETTE_NOCTURNE =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(4, 6, 10, 0.18) 38%, rgba(2, 4, 8, 0.62) 100%)";
const DOF_VIGNETTE_DAYLIGHT =
  "radial-gradient(ellipse 70% 70% at 50% 50%, rgba(0, 0, 0, 0) 44%, rgba(16, 20, 28, 0.1) 100%)";
const DOF_VIGNETTE_STACK_LIT =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0, 0, 0, 0) 48%, rgba(10, 14, 24, 0.1) 100%)";
const DOF_VIGNETTE_STACK_NOCTURNE =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(4, 6, 10, 0.12) 45%, rgba(2, 4, 8, 0.45) 100%)";
const DOF_VIGNETTE_STACK_DAYLIGHT =
  "radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0, 0, 0, 0) 50%, rgba(16, 20, 28, 0.06) 100%)";
const DOF_ENTER_EASE = [0.33, 1, 0.68, 1] as const;

type CanvasViewport = ReturnType<typeof useCanvasViewport>;

/** The depth-of-field backdrops follow the camera; so does the lamp. */
export const useDofBackdrops = (
  viewport: CanvasViewport,
  state: { expandedStackId: string | null; focusedItemId: string | null }
) => {
  const dofBackdropsRef = useRef(new Set<HTMLDivElement>());
  const positionDofBackdrops = useCallback((vp: ViewportState) => {
    const currentScale = vp.scale || 1;
    const translate = `${-vp.positionX / currentScale - 2}px ${-vp.positionY / currentScale - 2}px`;
    for (const element of dofBackdropsRef.current) {
      element.style.translate = translate;
    }
  }, []);
  const registerDofBackdrop = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) {
        return;
      }
      dofBackdropsRef.current.add(element);
      const vp = viewport.viewportRef.current;
      const currentScale = vp.scale || 1;
      element.style.translate = `${-vp.positionX / currentScale - 2}px ${-vp.positionY / currentScale - 2}px`;
      return () => {
        dofBackdropsRef.current.delete(element);
      };
    },
    [viewport.viewportRef]
  );
  const handleTransform = useCallback(
    (ref: ReactZoomPanPinchRef) => {
      viewport.onTransformed(ref);
      positionDofBackdrops(ref.state);
      syncLampTransform();
    },
    [positionDofBackdrops, viewport]
  );

  useLayoutEffect(() => {
    if (state.focusedItemId || state.expandedStackId) {
      positionDofBackdrops(viewport.viewportRef.current);
    }
  }, [
    positionDofBackdrops,
    state.expandedStackId,
    state.focusedItemId,
    viewport.viewportRef,
  ]);
  return { handleTransform, registerDofBackdrop };
};

interface DofOverlaysOptions {
  focusedItemId: string | null;
  isLampOn: boolean;
  items: ReadonlyMap<string, CanvasItem>;
  lightingMode: LightingMode;
  overlays: string[];
  registerDofBackdrop: (
    element: HTMLDivElement | null
  ) => (() => void) | undefined;
  viewport: CanvasViewport;
}

/** One optical DOF layer per open folder or focused item. */
export const renderDofOverlays = ({
  focusedItemId,
  isLampOn,
  items,
  lightingMode,
  overlays,
  registerDofBackdrop,
  viewport,
}: DofOverlaysOptions) =>
  overlays.map((id) => {
    const item = items.get(id);
    if (!item) {
      return null;
    }
    const isFocusOverlay = id === focusedItemId;
    const blurPx = isFocusOverlay ? 8 : 4.5;
    let vignette = DOF_VIGNETTE_STACK_DAYLIGHT;
    if (isFocusOverlay) {
      if (lightingMode === "nocturne") {
        vignette = DOF_VIGNETTE_NOCTURNE;
      } else if (isLampOn) {
        vignette = DOF_VIGNETTE_LIT;
      } else {
        vignette = DOF_VIGNETTE_DAYLIGHT;
      }
    } else if (lightingMode === "nocturne") {
      vignette = DOF_VIGNETTE_STACK_NOCTURNE;
    } else if (isLampOn) {
      vignette = DOF_VIGNETTE_STACK_LIT;
    }
    // Single viewport-sized optical DOF layer (no mask pass or
    // stacked second blur) for both focused items and expanded
    // folders, keeping rack-focus smooth on 60/120Hz screens.
    return (
      <motion.div
        animate={{ opacity: 1 }}
        className="pointer-events-auto absolute top-0 left-0 cursor-pointer will-change-[backdrop-filter,opacity]"
        data-dof-backdrop
        exit={{
          opacity: 0,
          transition: { duration: 0.28, ease: "easeInOut" },
        }}
        initial={{ opacity: 0 }}
        key={`dof-${id}`}
        ref={registerDofBackdrop}
        style={{
          backdropFilter: `blur(${blurPx}px) contrast(1.02) saturate(1.03)`,
          background: vignette,
          height: viewport.dimensions.height / (viewport.scale || 1) + 4,
          translate: `${-viewport.viewportRef.current.positionX / (viewport.viewportRef.current.scale || 1) - 2}px ${-viewport.viewportRef.current.positionY / (viewport.viewportRef.current.scale || 1) - 2}px`,
          width: viewport.dimensions.width / (viewport.scale || 1) + 4,
          zIndex: item.zIndex - 1,
        }}
        transition={{
          delay: 0.016,
          duration: 0.36,
          ease: DOF_ENTER_EASE,
        }}
      />
    );
  });
