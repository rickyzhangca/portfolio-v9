import { type RefObject } from "react";
import { getTimelineCamera, LABEL_SPACE_PX, type TimelineGeometry } from "@/lib/time-machine";
import { DEPTH_BAND_MARGIN_PX, DEPTH_LAYERS } from "./time-machine-constants";

export interface DepthOfFieldProps {
  geometry: TimelineGeometry;
  leftRef: RefObject<HTMLDivElement | null>;
  rightRef: RefObject<HTMLDivElement | null>;
}

/**
 * The timeline's soft sides, from the screen's edges to the middle window's,
 * over the band its windows and labels rest in; the stage fades them.
 */
export const DepthOfField = ({ geometry, leftRef, rightRef }: DepthOfFieldProps) => {
  const { timelineScale, viewport } = geometry;
  const windowHeight = geometry.window.height * timelineScale;
  // getTimelineCamera centres the row, labels included, a little high.
  const windowTop = (viewport.height - LABEL_SPACE_PX - windowHeight) / 2;
  const top = windowTop - DEPTH_BAND_MARGIN_PX;
  const height = windowHeight + LABEL_SPACE_PX + 2 * DEPTH_BAND_MARGIN_PX;
  const width = (viewport.width - geometry.window.width * timelineScale) / 2;
  return (
    <>
      {(["left", "right"] as const).map((side) => (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[6]"
          data-time-machine-depth={side}
          key={side}
          ref={side === "left" ? leftRef : rightRef}
          style={{ [side]: 0, height, top, visibility: "hidden", width }}
        >
          {DEPTH_LAYERS.map(({ blur, fade, reach }) => {
            // Opaque from the screen's edge, easing out towards the middle.
            const towards = side === "left" ? "to right" : "to left";
            const mask = `linear-gradient(${towards}, black ${(reach - fade) * 100}%, transparent ${reach * 100}%)`;
            // Each layer composites on its own: Chrome squashed the three
            // overlapping masked backdrops into one layer and drew none.
            return (
              <div
                className="absolute inset-0 will-change-transform"
                key={blur}
                style={{
                  backdropFilter: `blur(${blur}px)`,
                  maskImage: mask,
                  WebkitBackdropFilter: `blur(${blur}px)`,
                  WebkitMaskImage: mask,
                }}
              />
            );
          })}
        </div>
      ))}
    </>
  );
};
