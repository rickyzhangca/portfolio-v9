import { animate, cancelFrame, frame } from "framer-motion";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { SPRING_PRESETS } from "@/lib/animation";
import { RETURN_FADE, RETURN_FADE_MIN_SCROLL } from "./reader-shell-types";

export function useReaderPresence(
  isPresent: boolean,
  viewportRef: RefObject<HTMLDivElement | null>
) {
  const wasPresentRef = useRef(isPresent);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    // A canceled exit reuses the open dialog, so Base UI's initialFocus won't rerun.
    if (isPresent && !wasPresentRef.current) {
      viewportRef.current?.focus({ preventScroll: true });
    }
    wasPresentRef.current = isPresent;
  }, [isPresent]);
}

export function useReaderBackdropSpread({
  backdropRef,
  contentLayoutId,
  isPresent,
  reducedMotion,
  viewportRef,
}: {
  backdropRef: RefObject<HTMLDivElement | null>;
  contentLayoutId: string | undefined;
  isPresent: boolean;
  reducedMotion: boolean | null;
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  const spreadRef = useRef(reducedMotion ? 1 : 0);
  // Expand the white sheet smoothly out from the flying paper card to the
  // full viewport on open, and pull it back in from all four screen edges
  // into the shrinking paper on close so the whole screen reads as one sheet.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    const backdrop = backdropRef.current;
    if (!(backdrop && contentLayoutId)) {
      return;
    }
    if (reducedMotion) {
      spreadRef.current = isPresent ? 1 : 0;
      backdrop.style.clipPath = "";
      return;
    }
    const writeClip = () => {
      const surface = viewportRef.current?.querySelector<HTMLElement>(
        "[data-paper-surface]"
      );
      const spread = Math.max(0, Math.min(1, spreadRef.current));
      if (!surface || spread >= 0.998) {
        backdrop.style.clipPath = "";
        return;
      }
      const rect = surface.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) {
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const stay = 1 - spread;
      const top = Math.max(0, rect.top * stay);
      const right = Math.max(0, (vw - rect.right) * stay);
      const bottom = Math.max(0, (vh - rect.bottom) * stay);
      const left = Math.max(0, rect.left * stay);
      const radius = 3 * stay;
      backdrop.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${radius.toFixed(1)}px)`;
    };
    const syncFrame = () => {
      writeClip();
    };
    frame.postRender(syncFrame, true);
    const controls = animate(
      spreadRef.current,
      isPresent ? 1 : 0,
      isPresent
        ? {
            ...SPRING_PRESETS.smooth,
            onComplete: () => {
              spreadRef.current = 1;
              cancelFrame(syncFrame);
              backdrop.style.clipPath = "";
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
        : {
            duration: 0.2,
            ease: [0.32, 0, 0.2, 1],
            onComplete: () => {
              spreadRef.current = 0;
            },
            onUpdate: (value) => {
              spreadRef.current = value;
            },
          }
    );
    return () => {
      controls.stop();
      cancelFrame(syncFrame);
    };
  }, [contentLayoutId, isPresent, reducedMotion]);
}

export function useReaderReturnSlide(
  isPresent: boolean,
  documentRef: RefObject<HTMLDivElement | null>,
  returnScrollRef: RefObject<number>
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  useLayoutEffect(() => {
    const documentElement = documentRef.current;
    const offset = returnScrollRef.current;
    if (!documentElement || isPresent || offset <= 0) {
      return;
    }
    // The viewport is already at the top for the projection measurement.
    // Slide the page down from the scrolled position on the same spring.
    documentElement.style.transform = `translateY(${-offset}px)`;
    const controls = animate(offset, 0, {
      ...SPRING_PRESETS.smooth,
      onUpdate: (value) => {
        documentElement.style.transform =
          value <= 0.5 ? "" : `translateY(${-value}px)`;
      },
    });
    // The card shows the top of the page, so text still sliding down would
    // cross it as a second copy. Clear it before the paper starts to fade.
    const fade =
      offset > RETURN_FADE_MIN_SCROLL
        ? animate(1, 0, {
            ...RETURN_FADE,
            onUpdate: (value) => {
              documentElement.style.opacity = String(value);
            },
          })
        : null;
    return () => {
      controls.stop();
      fade?.stop();
      documentElement.style.transform = "";
      documentElement.style.opacity = "";
    };
  }, [isPresent]);
}
