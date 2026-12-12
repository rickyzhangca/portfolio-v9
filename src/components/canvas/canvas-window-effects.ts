"use no memo";

import { type RefObject, useEffect, useLayoutEffect } from "react";
import { pauseLamp, wakeLamp } from "@/components/lighting/desk-lamp";
import { watchLampScene } from "@/components/lighting/lamp-scene";

/** A long press would open the browser's image and text menu over the canvas. */
const suppressTouchContextMenu = (event: Event) => {
  if (!(event.target instanceof Element && event.target.closest("a[href]"))) {
    event.preventDefault();
  }
};

interface CanvasWindowEffectsOptions {
  canvasVisible: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  isCoarsePointer: boolean;
  isLampOn: boolean;
  readerOpen: boolean;
}

/** Lamp watching and pausing, touch menus and overscroll for the canvas. */
export const useCanvasWindowEffects = ({
  canvasVisible,
  containerRef,
  isCoarsePointer,
  isLampOn,
  readerOpen,
}: CanvasWindowEffectsOptions) => {
  useEffect(() => {
    const root = containerRef.current;
    if (root && isLampOn) {
      return watchLampScene(root);
    }
  }, [containerRef, isLampOn]);
  useLayoutEffect(() => {
    if (!canvasVisible) {
      pauseLamp(true, "canvas");
      return () => pauseLamp(false, "canvas");
    }
    if (!readerOpen) {
      pauseLamp(false, "canvas");
      wakeLamp();
      return () => pauseLamp(false, "canvas");
    }
    // Keep the lamp running while cards repel outward and the reader backdrop
    // fades in, then pause once the opaque white sheet covers the desk.
    wakeLamp();
    const timer = window.setTimeout(() => {
      pauseLamp(true, "canvas");
    }, 450);
    return () => {
      window.clearTimeout(timer);
      pauseLamp(false, "canvas");
    };
  }, [canvasVisible, readerOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!(container && isCoarsePointer)) {
      return;
    }
    container.addEventListener("contextmenu", suppressTouchContextMenu);
    return () =>
      container.removeEventListener("contextmenu", suppressTouchContextMenu);
  }, [containerRef, isCoarsePointer]);

  useEffect(() => {
    if (!canvasVisible) {
      return;
    }
    // Pulling the page down must not refresh or bounce while the canvas pans.
    const root = document.documentElement;
    const previous = root.style.overscrollBehavior;
    root.style.overscrollBehavior = "none";
    return () => {
      root.style.overscrollBehavior = previous;
    };
  }, [canvasVisible]);
};
