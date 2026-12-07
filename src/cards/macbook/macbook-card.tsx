import { useAtom } from "jotai";
import type { MouseEvent, PointerEvent } from "react";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import macbookImage from "@/assets/macbook/macbook.webp";
import type { MacbookCardContent } from "@/cards/registry";
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import { deskLampAtom } from "@/context/atoms";
import {
  APPLE_LOGO_CENTER,
  APPLE_LOGO_HEIGHT_RATIO,
  APPLE_LOGO_PATH,
  APPLE_LOGO_VIEWBOX,
} from "@/lib/macbook-logo";
import { tw } from "@/lib/utils";
import type { Position } from "@/types/canvas";

// The Liquid Glass sticker note Swag uses; its chunk loads once focused.
const loadStickerLabel = () =>
  import("@/components/groups/swag-label").then((module) => ({
    default: module.SwagLabel,
  }));
const StickerLabel = lazy(loadStickerLabel);

// Loaded only when WebGPU lighting is active, outside the first view's JS.
const LitMacbook = lazy(() =>
  import("@/components/lighting/lit-macbook").then((module) => ({
    default: module.LitMacbook,
  }))
);

interface MacbookCardProps {
  content: MacbookCardContent;
  isFocused?: boolean;
}

interface StickerTooltipState {
  anchor: HTMLImageElement;
  description: string;
  /** Viewport pointer when a mouse opened it; null for touch (anchored). */
  pointer: Position | null;
  stickerSrc: string;
}

/** Subtle foreground parallax (px) while focused so the lifted lid reads in 3D. */
const FOCUS_PARALLAX_PX = 7;
const FOCUS_PARALLAX_RATE = 10;

/**
 * Night veils over the DOM laptop, which only the glass tooltip pictures. The
 * lit lid is unevenly lit (darkest near the top left, ~30% of the DOM lid) and
 * the lit stickers ~67%: the veil under the stickers takes the lid to its
 * darkest (0.67 × 0.45), so the dark glass always reads darker than the desk
 * it bends, and the one over them dims the stickers too.
 */
const NIGHT_LID_VEIL_STYLE = { opacity: "calc(var(--night) * 0.55)" } as const;
const NIGHT_VEIL_STYLE = { opacity: "calc(var(--night) * 0.33)" } as const;
const NIGHT_VEIL_CLASS =
  "pointer-events-none absolute inset-0 rounded-[16px] bg-black";

const APPLE_LOGO_STYLE = {
  aspectRatio: `${APPLE_LOGO_VIEWBOX.width} / ${APPLE_LOGO_VIEWBOX.height}`,
  height: `${APPLE_LOGO_HEIGHT_RATIO * 100}%`,
  left: `${APPLE_LOGO_CENTER.x * 100}%`,
  top: `${APPLE_LOGO_CENTER.y * 100}%`,
} as const;

const MacbookCardComponent = ({
  content,
  isFocused = false,
}: MacbookCardProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickerRefs = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const pointerTypeRef = useRef("mouse");
  const stickerRefCallbacksRef = useRef(
    new Map<string, (element: HTMLImageElement | null) => void>()
  );
  const [tooltip, setTooltip] = useState<StickerTooltipState | null>(null);
  const [isLampOn, setLampOn] = useAtom(deskLampAtom);
  const handleLitFail = useCallback(() => setLampOn(false), [setLampOn]);

  const findStickerAt = useCallback(
    (clientX: number, clientY: number) => {
      // Last painted is on top: the shoe overlaps the Cities sticker's corner.
      for (const sticker of [...content.stickers].reverse()) {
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
    [content.stickers]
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
  }, [isFocused]);

  return (
    <div
      className="relative h-full w-full"
      onClickCapture={handleClickCapture}
      onPointerDown={handlePointerDown}
      onPointerLeave={handleStickerPointerLeave}
      onPointerMove={handleStickerPointerMove}
      ref={containerRef}
    >
      {/* MacBook base image. Under the lamp the lit canvas covers it and the
          stickers; they stay painted so the glass tooltip can picture them. */}
      {/* biome-ignore lint/correctness/useImageSize: dimensions set by CSS classes */}
      <img
        alt="MacBook"
        className={tw(
          "pointer-events-none h-full w-full object-fill transition-[filter] duration-300",
          isFocused && !isLampOn && "drop-shadow-[0_28px_42px_rgba(0,0,0,0.22)]"
        )}
        src={macbookImage}
      />

      {isLampOn ? (
        // Hidden under the lit canvas: night veils that dim the DOM laptop in
        // the glass tooltip's picture, as the lamp does on screen. The logo
        // stays above this one: the lit logo stays bright at night.
        <div className={NIGHT_VEIL_CLASS} style={NIGHT_LID_VEIL_STYLE} />
      ) : null}

      {/* Apple logo, a vector so it stays sharp when focused */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        style={APPLE_LOGO_STYLE}
        viewBox={`0 0 ${APPLE_LOGO_VIEWBOX.width} ${APPLE_LOGO_VIEWBOX.height}`}
      >
        <defs>
          <linearGradient id="macbook-logo-fill" x1="0" x2="1" y1="1" y2="0">
            <stop offset="0" stopColor="#efece5" />
            <stop offset="1" stopColor="#d8d3c8" />
          </linearGradient>
        </defs>
        <path d={APPLE_LOGO_PATH} fill="url(#macbook-logo-fill)" />
      </svg>

      {/* Stickers layer */}
      {content.stickers.map((sticker) => (
        <img
          alt={sticker.description}
          className={tw(
            "pointer-events-auto absolute cursor-default drop-shadow-[0_0.5px_1px_rgba(0,0,0,0.22)] transition",
            isFocused &&
              tooltip?.stickerSrc === sticker.src &&
              "-translate-y-px drop-shadow-sm"
          )}
          data-description={sticker.description}
          data-sticker-src={sticker.src}
          height={sticker.height}
          key={sticker.src}
          ref={getStickerRef(sticker.src)}
          src={sticker.src}
          style={{
            height: `${sticker.height}px`,
            left: `${sticker.x}%`,
            top: `${sticker.y}%`,
            transform: "translate(-50%, -50%)",
            width: `${sticker.width}px`,
          }}
          width={sticker.width}
        />
      ))}
      {isLampOn ? (
        <div className={NIGHT_VEIL_CLASS} style={NIGHT_VEIL_STYLE} />
      ) : null}
      {isLampOn ? (
        <Suspense fallback={<HoldFirstView />}>
          <LitMacbook
            hoveredSticker={isFocused ? (tooltip?.stickerSrc ?? null) : null}
            isFocused={isFocused}
            lidSrc={macbookImage}
            onFail={handleLitFail}
            stickers={content.stickers}
          />
        </Suspense>
      ) : null}
      {isFocused && tooltip ? (
        <Suspense fallback={null}>
          <StickerLabel
            anchor={tooltip.anchor}
            key={tooltip.stickerSrc}
            label={tooltip.description}
            onClose={closeTooltip}
            pointer={tooltip.pointer}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export const MacbookCard = memo(MacbookCardComponent);
