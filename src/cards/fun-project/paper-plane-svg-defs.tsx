"use no memo";

import type { PaperPlaneVariant } from "@/lib/origami-plane";
import type { FALLBACK_SHAPES } from "./paper-plane-shapes";

export interface PaperPlaneIds {
  lowerBaseFillId: string;
  lowerClipId: string;
  lowerGridId: string;
  lowerTopFillId: string;
  shadowBlurId: string;
  upperBaseFillId: string;
  upperClipId: string;
  upperGridId: string;
  upperTopClipId: string;
  upperTopFillId: string;
}

export type PaperPlaneShape = (typeof FALLBACK_SHAPES)[PaperPlaneVariant];

// The patterns, clip paths and paper gradients the folded-paper fallback uses.
export const PaperPlaneDefs = ({
  ids: {
    lowerBaseFillId,
    lowerClipId,
    lowerGridId,
    lowerTopFillId,
    upperBaseFillId,
    upperClipId,
    upperGridId,
    upperTopClipId,
    upperTopFillId,
  },
  shape,
}: {
  ids: PaperPlaneIds;
  shape: PaperPlaneShape;
}) => (
  <>
    <pattern
      height="8.5"
      id={upperGridId}
      patternTransform={`translate(${shape.noseX} 116) rotate(${shape.gridAngleDeg})`}
      patternUnits="userSpaceOnUse"
      width="8.5"
    >
      <path
        d="M8.5 0H0V8.5"
        fill="none"
        stroke="#5c94d4"
        strokeOpacity="0.25"
        strokeWidth="0.6"
      />
    </pattern>
    <pattern
      height="8.5"
      id={lowerGridId}
      patternTransform={`translate(${shape.noseX} 116) rotate(${-shape.gridAngleDeg})`}
      patternUnits="userSpaceOnUse"
      width="8.5"
    >
      <path
        d="M8.5 0H0V8.5"
        fill="none"
        stroke="#5c94d4"
        strokeOpacity="0.25"
        strokeWidth="0.6"
      />
    </pattern>

    <clipPath id={upperClipId}>
      <polygon points={shape.upperWingBase} />
    </clipPath>
    <clipPath id={lowerClipId}>
      <polygon points={shape.lowerWingBase} />
    </clipPath>
    <clipPath id={upperTopClipId}>
      <polygon points={shape.upperWingBase} />
    </clipPath>

    <linearGradient id={upperBaseFillId} x1="0%" x2="80%" y1="0%" y2="100%">
      <stop offset="0%" stopColor="#fdfdfc" />
      <stop offset="100%" stopColor="#f5f6f7" />
    </linearGradient>
    <linearGradient id={upperTopFillId} x1="0%" x2="80%" y1="0%" y2="100%">
      <stop offset="0%" stopColor="#ffffff" />
      <stop offset="100%" stopColor="#f8f9fa" />
    </linearGradient>
    <linearGradient id={lowerBaseFillId} x1="0%" x2="80%" y1="0%" y2="100%">
      <stop offset="0%" stopColor="#f6f7f8" />
      <stop offset="100%" stopColor="#edeff2" />
    </linearGradient>
    <linearGradient id={lowerTopFillId} x1="0%" x2="80%" y1="0%" y2="100%">
      <stop offset="0%" stopColor="#fafbfc" />
      <stop offset="100%" stopColor="#f2f3f5" />
    </linearGradient>
  </>
);
