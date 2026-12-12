import { type RefObject, useEffect } from "react";

/** Subtle foreground parallax (px) while focused so the lifted lid reads in 3D. */
const FOCUS_PARALLAX_PX = 7;
const FOCUS_PARALLAX_RATE = 10;

/** Foreground-only parallax while focused, driven by the mouse. */
export function useFocusParallax(
  containerRef: RefObject<HTMLDivElement | null>,
  isFocused: boolean
) {
  // Subtle foreground-only parallax while focused: keeps the blurred backdrop
  // 100% static (GPU-cached) while giving the lifted laptop palpable Z-depth.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    if (!isFocused) {
      element.style.translate = "";
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let frameId = 0;
    let lastTime = 0;

    const step = (time: number) => {
      frameId = 0;
      const elapsed = lastTime
        ? Math.min((time - lastTime) / 1000, 0.05)
        : 1 / 60;
      lastTime = time;
      const follow = 1 - Math.exp(-elapsed * FOCUS_PARALLAX_RATE);
      currentX += (targetX - currentX) * follow;
      currentY += (targetY - currentY) * follow;
      if (Math.hypot(targetX - currentX, targetY - currentY) < 0.05) {
        currentX = targetX;
        currentY = targetY;
      } else {
        frameId = requestAnimationFrame(step);
      }
      element.style.translate = `${currentX.toFixed(2)}px ${currentY.toFixed(2)}px`;
    };

    const schedule = () => {
      if (!frameId) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(step);
      }
    };

    const onPointerMove = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const nx = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const ny = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      targetX = -nx * FOCUS_PARALLAX_PX;
      targetY = -ny * FOCUS_PARALLAX_PX;
      schedule();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      cancelAnimationFrame(frameId);
      element.style.translate = "";
    };
  }, [containerRef, isFocused]);
}
