import {
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { MacbookCardContent } from "@/cards/registry";
import type { Position } from "@/types/canvas";

// The Liquid Glass sticker note Swag uses; its chunk loads once focused.
export const loadStickerLabel = () =>
  import("@/components/groups/swag-label").then((module) => ({
    default: module.SwagLabel,
  }));

interface StickerTooltipState {
  anchor: HTMLImageElement;
  description: string;
  /** Viewport pointer when a mouse opened it; null for touch (anchored). */
  pointer: Position | null;
  stickerSrc: string;
}

export function useStickerTooltip(
  stickers: MacbookCardContent["stickers"],
  isFocused: boolean
) {
  const stickerRefs = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const pointerTypeRef = useRef("mouse");
  const stickerRefCallbacksRef = useRef(
    new Map<string, (element: HTMLImageElement | null) => void>()
  );
  const [tooltip, setTooltip] = useState<StickerTooltipState | null>(null);

  const findStickerAt = useCallback(
    (clientX: number, clientY: number) => {
      // Last painted is on top: the shoe overlaps the Cities sticker's corner.
      for (const sticker of [...stickers].reverse()) {
        const element = stickerRefs.current.get(sticker.src);
        if (!element) {
          continue;
        }

        const rect = element.getBoundingClientRect();
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          return {
            anchor: element,
            description: sticker.description,
            stickerSrc: sticker.src,
          };
        }
      }
      return null;
    },
    [stickers]
  );

  // The note follows the pointer by itself; state changes only when the
  // sticker under the pointer does.
  const handleStickerPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!isFocused) {
        return;
      }

      const hoveredSticker = findStickerAt(event.clientX, event.clientY);
      const pointer =
        event.pointerType === "mouse"
          ? { x: event.clientX, y: event.clientY }
          : null;

      setTooltip((prev) => {
        if (!hoveredSticker) {
          return prev ? null : prev;
        }
        if (prev && prev.stickerSrc === hoveredSticker.stickerSrc) {
          return prev;
        }
        return { ...hoveredSticker, pointer };
      });
    },
    [findStickerAt, isFocused]
  );

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      pointerTypeRef.current = event.pointerType;
      handleStickerPointerMove(event);
    },
    [handleStickerPointerMove]
  );

  // A tap on a sticker reads its note; only the rest of the laptop unfocuses it.
  const handleClickCapture = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (
        isFocused &&
        pointerTypeRef.current !== "mouse" &&
        findStickerAt(event.clientX, event.clientY)
      ) {
        event.stopPropagation();
      }
    },
    [findStickerAt, isFocused]
  );

  const handleStickerPointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      // A finger lifting is not leaving: the note stays until the next tap.
      if (event.pointerType === "mouse") {
        setTooltip(null);
      }
    },
    []
  );

  const getStickerRef = useCallback((src: string) => {
    let callback = stickerRefCallbacksRef.current.get(src);
    if (!callback) {
      callback = (element: HTMLImageElement | null) => {
        stickerRefs.current.set(src, element);
      };
      stickerRefCallbacksRef.current.set(src, callback);
    }
    return callback;
  }, []);

  const closeTooltip = useCallback(() => setTooltip(null), []);

  useEffect(() => {
    if (isFocused) {
      loadStickerLabel().catch(() => undefined);
    } else {
      setTooltip(null);
    }
  }, [isFocused]);

  return {
    closeTooltip,
    getStickerRef,
    handlers: {
      onClickCapture: handleClickCapture,
      onPointerDown: handlePointerDown,
      onPointerLeave: handleStickerPointerLeave,
      onPointerMove: handleStickerPointerMove,
    },
    tooltip,
  };
}
