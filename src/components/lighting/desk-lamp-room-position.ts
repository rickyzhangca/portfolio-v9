import { type RefObject, useEffect } from "react";
import { getLampPointer, getNocturneMix, subscribeLamp } from "./desk-lamp";

/** Top 2D overlay hides completely once faded past this threshold. */
const ROOM_OVERLAY_EPSILON = 0.002;

export const useRoomPosition = (
  ref: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>
) => {
  useEffect(() => {
    const element = ref.current;
    const canvas = canvasRef.current;
    if (!(element && canvas)) {
      return;
    }
    // Fade in after mount so the room dims instead of snapping dark.
    const fade = requestAnimationFrame(() => {
      element.style.opacity = "1";
    });
    let previous = "";
    let previousRoomAlpha = "";
    let previousHidden: boolean | null = null;
    const applyPosition = (x: string, y: string) => {
      canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const applyRoomVisibility = (alpha: number) => {
      const hidden = alpha <= ROOM_OVERLAY_EPSILON;
      const alphaStr = hidden ? "0" : alpha.toFixed(3);
      if (alphaStr !== previousRoomAlpha) {
        previousRoomAlpha = alphaStr;
        canvas.style.opacity = alphaStr;
      }
      if (hidden !== previousHidden) {
        previousHidden = hidden;
        const display = hidden ? "none" : "";
        canvas.style.display = display;
        element.style.display = display;
      }
    };
    const unsubscribe = subscribeLamp((lamp) => {
      const roomAlpha = Math.max(0, 1 - getNocturneMix());
      const hidden = roomAlpha <= ROOM_OVERLAY_EPSILON;
      const alphaStr = hidden ? "0" : roomAlpha.toFixed(3);
      const x = lamp.x.toFixed(1);
      const y = lamp.y.toFixed(1);
      const moved = !hidden && `${x} ${y}` !== previous;
      const alphaChanged =
        alphaStr !== previousRoomAlpha || hidden !== previousHidden;
      // Skip sub-pixel steps and hidden Nocturne frames.
      if (!(moved || alphaChanged)) {
        return;
      }
      if (moved) {
        previous = `${x} ${y}`;
      }
      return () => {
        if (alphaChanged) {
          applyRoomVisibility(roomAlpha);
        }
        if (moved) {
          applyPosition(x, y);
        }
      };
    });
    const initialAlpha = Math.max(0, 1 - getNocturneMix());
    applyRoomVisibility(initialAlpha);
    if (initialAlpha > ROOM_OVERLAY_EPSILON) {
      const initial = getLampPointer();
      const initialX = initial.x.toFixed(1);
      const initialY = initial.y.toFixed(1);
      previous = `${initialX} ${initialY}`;
      applyPosition(initialX, initialY);
    }
    return () => {
      cancelAnimationFrame(fade);
      unsubscribe();
    };
  }, [ref, canvasRef]);
};
