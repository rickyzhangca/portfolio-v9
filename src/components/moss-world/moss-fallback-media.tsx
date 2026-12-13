import type { RefObject } from "react";
import type { MossProjectSlide } from "@/lib/moss-project";
import {
  MOSS_INFO_GAP_PX,
  MOSS_INFO_HEIGHT_PX,
  MOSS_MEDIA_RADIUS,
  MOSS_SCREEN_PAD_PX,
} from "@/lib/moss-screen-layout";
import { restPx } from "./moss-rest-px";

interface MossFallbackMediaProps {
  screenRef: RefObject<HTMLDivElement | null>;
  slide: MossProjectSlide;
  tapPulse: number;
  title: string;
}

/** The screenshot in the screen's media box when WebGPU is unavailable. */
export const MossFallbackMedia = ({
  screenRef,
  slide,
  tapPulse,
  title,
}: MossFallbackMediaProps) => (
  <div
    className="absolute flex items-center justify-center"
    data-moss-fallback-screen=""
    data-tap-pulse={tapPulse}
    ref={screenRef}
    style={{
      // `getMossMediaBox`, in rest px.
      bottom: restPx(
        MOSS_SCREEN_PAD_PX + MOSS_INFO_GAP_PX + MOSS_INFO_HEIGHT_PX
      ),
      left: restPx(MOSS_SCREEN_PAD_PX),
      right: restPx(MOSS_SCREEN_PAD_PX),
      top: restPx(MOSS_SCREEN_PAD_PX),
    }}
  >
    {slide.kind === "video" ? (
      <video
        autoPlay
        className="h-auto max-h-full w-auto max-w-full object-contain"
        key={slide.src}
        loop
        muted
        playsInline
        poster={slide.poster}
        src={slide.src}
        style={{ borderRadius: MOSS_MEDIA_RADIUS }}
      />
    ) : (
      <img
        alt={`${title} — ${slide.label}`}
        className="h-auto max-h-full w-auto max-w-full object-contain"
        height={900}
        key={slide.src}
        src={slide.src}
        style={{ borderRadius: MOSS_MEDIA_RADIUS }}
        width={1200}
      />
    )}
  </div>
);
