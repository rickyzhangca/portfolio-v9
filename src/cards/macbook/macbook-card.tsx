import { useAtom } from "jotai";
import { lazy, memo, Suspense, useCallback, useRef } from "react";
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
import { useFocusParallax } from "./macbook-card-parallax";
import { loadStickerLabel, useStickerTooltip } from "./macbook-card-tooltip";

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
  const { closeTooltip, getStickerRef, handlers, tooltip } = useStickerTooltip(
    content.stickers,
    isFocused
  );
  const [isLampOn, setLampOn] = useAtom(deskLampAtom);
  const handleLitFail = useCallback(() => setLampOn(false), [setLampOn]);
  useFocusParallax(containerRef, isFocused);

  return (
    <div className="relative h-full w-full" {...handlers} ref={containerRef}>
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
