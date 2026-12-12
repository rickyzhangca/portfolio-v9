"use no memo";

import { motion } from "framer-motion";
import sideProjectsInkUrl from "@/assets/paper-plane/side-projects-ink.webp";
import { SPRING_PRESETS } from "@/lib/animation";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import { tw } from "@/lib/utils";
import type {
  getDomBodyAnimate,
  getDomShadowAnimate,
} from "./paper-plane-dom-pose";
import {
  PaperPlaneDefs,
  type PaperPlaneIds,
  type PaperPlaneShape,
} from "./paper-plane-svg-defs";

// Separate DOM desk shadow (hidden once WebGPU LitPaperPlane is live or while
// flying away): clearly drops below the tilted plane on hover.
export const PaperPlaneShadow = ({
  animate,
  elevated,
  shadowBlurId,
  shape,
}: {
  animate: ReturnType<typeof getDomShadowAnimate>;
  elevated: boolean;
  shadowBlurId: string;
  shape: PaperPlaneShape;
}) => (
  <motion.svg
    animate={animate}
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 overflow-visible"
    height={PLANE_HEIGHT}
    initial={false}
    transition={SPRING_PRESETS.quick}
    viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
    width={PLANE_WIDTH}
  >
    <defs>
      <filter height="190%" id={shadowBlurId} width="190%" x="-45%" y="-45%">
        <feGaussianBlur stdDeviation={elevated ? 7.5 : 4.5} />
      </filter>
    </defs>
    <polygon
      fill="#1b2236"
      filter={`url(#${shadowBlurId})`}
      points={shape.silhouette}
    />
  </motion.svg>
);

// DOM folded-paper fallback SVG (hidden once WebGPU is live or while away).
export const PaperPlaneBody = ({
  animate,
  away,
  ids,
  isLit,
  shape,
}: {
  animate: ReturnType<typeof getDomBodyAnimate>;
  away: boolean;
  ids: PaperPlaneIds;
  isLit: boolean;
  shape: PaperPlaneShape;
}) => (
  <motion.svg
    animate={animate}
    aria-hidden="true"
    className={tw(
      "relative block overflow-visible",
      (isLit || away) && "pointer-events-none"
    )}
    height={PLANE_HEIGHT}
    initial={false}
    transition={SPRING_PRESETS.quick}
    viewBox={`0 0 ${PLANE_WIDTH} ${PLANE_HEIGHT}`}
    width={PLANE_WIDTH}
  >
    <defs>
      <PaperPlaneDefs ids={ids} shape={shape} />
    </defs>

    {/* Wing base panels */}
    <polygon
      fill={`url(#${ids.upperBaseFillId})`}
      points={shape.upperWingBase}
    />
    <polygon
      fill={`url(#${ids.lowerBaseFillId})`}
      points={shape.lowerWingBase}
    />
    <rect
      clipPath={`url(#${ids.upperClipId})`}
      fill={`url(#${ids.upperGridId})`}
      height={PLANE_HEIGHT}
      width={PLANE_WIDTH}
    />
    <rect
      clipPath={`url(#${ids.lowerClipId})`}
      fill={`url(#${ids.lowerGridId})`}
      height={PLANE_HEIGHT}
      width={PLANE_WIDTH}
    />

    {/* Folded upper wing flaps */}
    <polygon fill={`url(#${ids.upperTopFillId})`} points={shape.upperWingTop} />
    <polygon fill={`url(#${ids.lowerTopFillId})`} points={shape.lowerWingTop} />
    <polygon fill={`url(#${ids.upperGridId})`} points={shape.upperWingTop} />
    <polygon fill={`url(#${ids.lowerGridId})`} points={shape.lowerWingTop} />

    {/* Subtle red notebook margin rule */}
    <line
      clipPath={`url(#${ids.upperClipId})`}
      stroke="#d6766e"
      strokeOpacity="0.28"
      strokeWidth="0.65"
      x1="44"
      x2="34"
      y1="20"
      y2="78"
    />

    {/* Ricky's handwritten `Side projects` on the upper wing */}
    <g clipPath={`url(#${ids.upperTopClipId})`}>
      <image
        height={shape.ink.height}
        href={sideProjectsInkUrl}
        opacity="0.92"
        transform={`translate(${shape.ink.cx} ${shape.ink.cy}) rotate(${shape.ink.angleDeg}) translate(${-shape.ink.width * 0.5} ${-shape.ink.height * 0.5})`}
        width={shape.ink.width}
      />
    </g>

    {/* Central keel groove & crisp paper edges */}
    <polygon fill="#e6e8ec" points={shape.keel} />
    <polygon
      fill="none"
      points={shape.silhouette}
      stroke="#cfd3da"
      strokeLinejoin="round"
      strokeWidth="0.7"
    />
    <path
      d={shape.creasePath}
      fill="none"
      stroke="#d4d8df"
      strokeLinejoin="round"
      strokeWidth="0.6"
    />
    <line
      stroke="#b6bcc6"
      strokeOpacity="0.45"
      strokeWidth="0.6"
      x1={shape.tailX}
      x2={shape.noseX}
      y1="116"
      y2="116"
    />
  </motion.svg>
);
