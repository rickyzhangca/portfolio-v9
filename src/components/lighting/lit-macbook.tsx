import { useEffect, useRef } from "react";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import { drawMacbook } from "./lit-macbook-draw";
import {
  CANVAS_MARGIN,
  ease,
  LID_FOCUS_LIFT,
  LID_HOVER_LIFT,
  LID_LIFT,
  type LitMacbookProps,
  STICKER_HOVER_LIFT,
  STICKER_LIFT,
} from "./lit-macbook-support";
import { runLitSurface } from "./lit-surface";
import type { LitImage } from "./macbook-renderer";

/**
 * Draws the MacBook and its stickers with WebGPU under a desk lamp. It sits
 * inside the card, so it inherits the canvas camera and the card's own
 * transforms; the DOM images underneath stay for hit-testing and alt text.
 * It takes its turns in the lit surfaces' shared redraw queue: drawing on
 * every lamp step outside it took a turn every frame the others then lacked.
 */
export const LitMacbook = ({
  hoveredSticker,
  isFocused = false,
  lidSrc,
  onFail,
  onReady,
  stickers,
}: LitMacbookProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRef = useRef(hoveredSticker);
  const focusedRef = useRef(isFocused);
  const callbacksRef = useRef({ onFail, onReady });

  useEffect(() => {
    hoveredRef.current = hoveredSticker;
    wakeLamp();
  }, [hoveredSticker]);

  useEffect(() => {
    focusedRef.current = isFocused;
    wakeLamp();
  }, [isFocused]);

  useEffect(() => {
    callbacksRef.current = { onFail, onReady };
  }, [onFail, onReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    if (!(canvas && container)) {
      return;
    }

    let cardHovered = false;
    const handleEnter = () => {
      cardHovered = true;
    };
    const handleLeave = () => {
      cardHovered = false;
    };
    container.addEventListener("pointerenter", handleEnter);
    container.addEventListener("pointerleave", handleLeave);

    const images: LitImage[] = [
      { kind: "lid", src: lidSrc },
      ...stickers.map((sticker) => ({
        kind: "sticker" as const,
        src: sticker.src,
      })),
    ];
    let lidLift = LID_LIFT;
    const stickerLifts = stickers.map(() => STICKER_LIFT);
    let failed = false;
    const fail = () => {
      // The DOM laptop stays underneath and shows again.
      if (!failed) {
        failed = true;
        callbacksRef.current.onFail();
      }
    };

    const unregisterCaster = registerDeskCaster(container, () => {
      const width = container.offsetWidth;
      const height = container.offsetHeight;
      if (!(width && height)) {
        return null;
      }
      // The lid fills the card (object-fill), whose size follows the real
      // laptop's 30.41 x 21.5 cm lid, so the shadow box is the card itself.
      return {
        bottomZ: 0,
        depth: 1.15,
        insetX: 0,
        insetY: 0,
        // Keep the laptop's own silhouette shadow across rest, focus and shrink
        // so unfocusing never drops or pops across the DOF backdrop handoff.
        planeOwned: false,
        radius: 16,
        restZ: LID_LIFT,
        shape: "box",
        topZ: lidLift,
      };
    });

    const stop = runLitSurface({
      attach: async (signal) => {
        const { createMacbookRenderer } = await import("./macbook-renderer");
        const created = await createMacbookRenderer(canvas, images, signal);
        created.lost.then((info) => {
          if (!signal.aborted) {
            console.warn("MacBook lighting lost its GPU device", info);
            fail();
          }
        });
        return created;
      },
      draw: (renderer, view) =>
        drawMacbook(renderer, view, stickers, lidLift, stickerLifts),
      element: container,
      holdsEntrance: true,
      label: "MacBook lighting",
      onFail: fail,
      onReady: () => callbacksRef.current.onReady?.(),
      receiverHeight: () => lidLift,
      overhang: CANVAS_MARGIN,
      step: (elapsed) => {
        let lidTarget = LID_LIFT;
        if (focusedRef.current) {
          lidTarget = LID_FOCUS_LIFT;
        } else if (cardHovered) {
          lidTarget = LID_HOVER_LIFT;
        }
        lidLift = ease(lidLift, lidTarget, elapsed);
        for (const [index, sticker] of stickers.entries()) {
          stickerLifts[index] = ease(
            stickerLifts[index] ?? STICKER_LIFT,
            hoveredRef.current === sticker.src
              ? STICKER_HOVER_LIFT
              : STICKER_LIFT,
            elapsed
          );
        }
        return [lidLift, ...stickerLifts];
      },
      // Lit before it scrolls into view, rather than dimming once on screen.
      warmOffscreen: true,
    });

    return () => {
      unregisterCaster();
      stop();
      container.removeEventListener("pointerenter", handleEnter);
      container.removeEventListener("pointerleave", handleLeave);
    };
  }, [lidSrc, stickers]);

  return (
    // The glass tooltip cannot read a WebGPU canvas back (it is cleared once
    // presented), so it pictures the DOM laptop this canvas covers instead.
    <canvas
      className="pointer-events-none absolute"
      data-glass-skip=""
      ref={canvasRef}
      style={{
        height: `calc(100% + ${CANVAS_MARGIN * 2}px)`,
        left: -CANVAS_MARGIN,
        top: -CANVAS_MARGIN,
        width: `calc(100% + ${CANVAS_MARGIN * 2}px)`,
      }}
    />
  );
};
