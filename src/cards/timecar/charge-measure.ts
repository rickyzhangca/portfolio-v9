import type { RefObject } from "react";
import {
  getLampConfig,
  type LampPosition,
} from "@/components/lighting/desk-lamp";
import { DEPARTURE, type Point } from "@/lib/flux-charge";
import { MAX_FIRE_PX, OFFSCREEN_PX } from "./charge-config";

export const measureDeskPoint = (
  bodyRef: RefObject<HTMLDivElement | null>
): Point | undefined => {
  const body = bodyRef.current;
  const desk = body?.closest<HTMLElement>(".react-transform-component");
  if (!(body && desk && desk.offsetWidth > 0)) {
    return;
  }
  const deskRect = desk.getBoundingClientRect();
  const zoom = deskRect.width / desk.offsetWidth;
  const rect = (body.parentElement ?? body).getBoundingClientRect();
  if (zoom <= 0) {
    return;
  }
  return {
    x: (rect.left + rect.width / 2 - deskRect.left) / zoom,
    y: (rect.top + rect.height / 2 - deskRect.top) / zoom,
  };
};

export const measureFireLength = (
  bodyRef: RefObject<HTMLDivElement | null>,
  width: number
) => {
  const rect = bodyRef.current?.getBoundingClientRect();
  const zoom = rect ? rect.width / width : 0;
  if (!(rect && zoom > 0)) {
    return 0;
  }
  return Math.min(
    MAX_FIRE_PX,
    Math.max(0, (rect.left + OFFSCREEN_PX) / zoom - DEPARTURE.slicePx)
  );
};

export const measureLamp = (
  canvas: HTMLCanvasElement,
  lamp: LampPosition | null
) => {
  const parent = canvas.parentElement;
  if (!(lamp && parent && parent.offsetWidth > 0)) {
    return;
  }
  const box = parent.getBoundingClientRect();
  const zoom = box.width / parent.offsetWidth;
  return {
    height: getLampConfig().heightPx / zoom,
    x: (lamp.x - box.left) / zoom,
    y: (lamp.y - box.top) / zoom,
  };
};
