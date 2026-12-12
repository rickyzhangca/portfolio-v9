import type { RefObject } from "react";
import {
  ARRIVAL,
  DEPARTURE,
  getArrivalLift,
  getLaunchLift,
} from "@/lib/flux-charge";
import {
  CUT_FEATHER_PX,
  MARGIN,
  ROAD_SHAKE_PX,
  SHAKE_FROM,
  SHAKE_PX,
} from "./charge-config";
import type { Trip } from "./flux-charge";

interface BodyTransformFrame {
  departedAt: number;
  getBlur: () => { reach: number; share: number };
  isShown: () => boolean;
  level: number;
  now: number;
  offset: number;
  reducedMotion: boolean;
  returnedAt: number;
  riftSince: number;
  trip: Trip;
  width: number;
}

export const writeBodyTransform = (
  canvas: HTMLCanvasElement,
  bodyRef: RefObject<HTMLDivElement | null>,
  frame: BodyTransformFrame
) => {
  const {
    departedAt,
    getBlur,
    isShown,
    level,
    now,
    offset,
    reducedMotion,
    returnedAt,
    riftSince,
    trip,
    width,
  } = frame;
  canvas.style.transform = offset === 0 ? "" : `translateX(${offset}px)`;
  const departing = trip === "departing";
  let cut: number | undefined;
  if (departing) {
    cut = -DEPARTURE.slicePx - offset;
  } else if (trip === "returning") {
    cut = ARRIVAL.slidePx - offset;
  }
  const coming =
    trip === "returning" &&
    now - returnedAt >= ARRIVAL.appearMs &&
    cut !== undefined &&
    cut < width + MARGIN;
  let mask = "";
  if (departing && cut !== undefined && cut > -MARGIN && riftSince < 0) {
    const at = MARGIN + cut;
    mask = `linear-gradient(to right, transparent ${at - CUT_FEATHER_PX.inside}px, #000 ${at + CUT_FEATHER_PX.outside}px)`;
  } else if (coming && cut !== undefined) {
    const at = MARGIN + cut;
    mask = `linear-gradient(to right, #000 ${at - CUT_FEATHER_PX.outside}px, transparent ${at + CUT_FEATHER_PX.inside}px)`;
  }
  canvas.style.maskImage = mask;
  canvas.style.setProperty("-webkit-mask-image", mask);
  const body = bodyRef.current;
  if (!body) {
    return;
  }
  if (departing && cut !== undefined && cut > 0) {
    body.style.clipPath = `inset(0 0 0 ${Math.min(width, cut)}px)`;
  } else if (trip === "returning" && cut !== undefined && cut < width) {
    body.style.clipPath = `inset(0 ${width - Math.max(0, cut)}px 0 0)`;
  } else {
    body.style.clipPath = "";
  }
  const share = isShown() ? getBlur().share : 1;
  body.style.opacity = share > 0 ? String(1 - share) : "";
  const shake = reducedMotion
    ? 0
    : (SHAKE_PX * Math.max(0, level - SHAKE_FROM)) / (1 - SHAKE_FROM);
  const moving = Math.abs(getBlur().reach) > 0.5 ? ROAD_SHAKE_PX : 0;
  const x = offset + (Math.random() * 2 - 1) * shake;
  const y = (Math.random() * 2 - 1) * (shake + moving);
  let lift = 0;
  if (trip === "departing") {
    lift = getLaunchLift(now - departedAt);
  } else if (trip === "returning") {
    lift = getArrivalLift(now - returnedAt);
  }
  const skew = (Math.atan(lift / (width / 2)) * 180) / Math.PI;
  body.style.transform =
    x !== 0 || y !== 0 || skew !== 0
      ? `translate(${x}px, ${y - lift * 0.3}px) skewY(${skew}deg)`
      : "";
};
