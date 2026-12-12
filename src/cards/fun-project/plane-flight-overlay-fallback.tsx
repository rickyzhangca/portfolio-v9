import type { Ref } from "react";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import { DOM_FALLBACK_SHAPES } from "./plane-flight-overlay-support";

// DOM 3D fallback (active without WebGPU, or briefly while GPU attaches).
export const PlaneFlightFallback = ({
  planeRef,
  shadowRef,
  variant,
}: {
  planeRef: Ref<HTMLDivElement>;
  shadowRef: Ref<HTMLDivElement>;
  variant: PaperPlaneVariant;
}) => {
  const fallbackShape = DOM_FALLBACK_SHAPES[variant];
  return (
    <>
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={shadowRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <polygon
            fill="#1b2236"
            points={fallbackShape.silhouette}
            style={{ filter: "blur(7px)" }}
          />
        </svg>
      </div>
      <div
        className="absolute top-0 left-0 will-change-transform"
        ref={planeRef}
        style={{ height: PLANE_HEIGHT, opacity: 0, width: PLANE_WIDTH }}
      >
        <svg
          aria-hidden="true"
          className="overflow-visible"
          height={PLANE_HEIGHT}
          viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
          width={PLANE_WIDTH}
        >
          <polygon
            fill="#fdfdfc"
            points={fallbackShape.upperBase}
            stroke="#cfd3da"
            strokeWidth="0.7"
          />
          <polygon
            fill="#f2f4f7"
            points={fallbackShape.lowerBase}
            stroke="#cfd3da"
            strokeWidth="0.7"
          />
          <polygon
            fill="#ffffff"
            points={fallbackShape.upperTop}
            stroke="#d4d8df"
            strokeWidth="0.55"
          />
          <polygon
            fill="#f7f8fa"
            points={fallbackShape.lowerTop}
            stroke="#d4d8df"
            strokeWidth="0.55"
          />
          <image
            height="33.6"
            href={sideProjectsInkUrl}
            opacity="0.92"
            transform="translate(164 77) rotate(16.5) translate(-48 -16.8)"
            width="96"
          />
        </svg>
      </div>
    </>
  );
};
