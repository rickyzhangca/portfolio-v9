import type { RefObject } from "react";
import { MOSS_FLOOR } from "@/lib/moss-floor";
import type { MossProjectSlide } from "@/lib/moss-project";
import { MOSS_MEDIA_BOX } from "@/lib/moss-screen-layout";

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
    className="absolute inset-x-0 top-0 overflow-hidden"
    data-moss-fallback-screen=""
    data-tap-pulse={tapPulse}
    ref={screenRef}
    style={{
      // `MOSS_MEDIA_BOX`, its four corners the screen's own radius.
      borderRadius: MOSS_FLOOR.ipad.screenCornerPx,
      height: MOSS_MEDIA_BOX.height,
    }}
  >
    {slide.kind === "video" ? (
      <video
        autoPlay
        className="h-full w-full object-cover"
        key={slide.src}
        loop
        muted
        playsInline
        poster={slide.poster}
        src={slide.src}
      />
    ) : (
      <img
        alt={`${title} — ${slide.label}`}
        className="h-full w-full object-cover"
        height={900}
        key={slide.src}
        src={slide.src}
        width={1200}
      />
    )}
  </div>
);
