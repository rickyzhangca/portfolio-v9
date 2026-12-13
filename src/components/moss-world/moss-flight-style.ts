import type { RefObject } from "react";
import { type FlightLens, getRowBox } from "./moss-flight-lens";
import type { MossGlassLens, MossTransitionState } from "./moss-renderer-types";

interface ForegroundRefs {
  backButton: RefObject<HTMLButtonElement | null>;
  dock: RefObject<HTMLElement | null>;
  flightLens: RefObject<FlightLens>;
  glassLenses: RefObject<[MossGlassLens | null, MossGlassLens | null]>;
  hudCard: RefObject<HTMLElement | null>;
  transition: RefObject<MossTransitionState>;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const resetDeskWindowStyle = (desk: HTMLElement | null | undefined) => {
  if (!desk) {
    return;
  }
  desk.removeAttribute("data-moss-flight");
  desk.style.transform = "";
  desk.style.opacity = "";
  desk.style.willChange = "";
  const shadowHost = desk.querySelector<HTMLElement>("[data-desk-shadow-host]");
  const wrapper = desk.querySelector<HTMLElement>(".react-transform-wrapper");
  for (const layer of [shadowHost, wrapper]) {
    if (layer) {
      layer.style.transform = "";
      layer.style.opacity = "";
      layer.style.willChange = "";
    }
  }
  const room = desk.querySelector<HTMLElement>("[data-lamp-room]");
  if (room) {
    room.style.transition = "";
    room.style.opacity = "1";
  }
};

export const applyDeskFlightStyle = (
  desk: HTMLElement,
  transform: string,
  opacity: string,
  roomOpacity: string
) => {
  desk.setAttribute("data-moss-flight", "");
  desk.style.transform = "";
  desk.style.opacity = "";
  const shadowHost = desk.querySelector<HTMLElement>("[data-desk-shadow-host]");
  const wrapper = desk.querySelector<HTMLElement>(".react-transform-wrapper");
  for (const layer of [shadowHost, wrapper]) {
    if (layer) {
      layer.style.willChange = "transform, opacity";
      layer.style.transform = transform;
      layer.style.opacity = opacity;
    }
  }
  const room = desk.querySelector<HTMLElement>("[data-lamp-room]");
  if (room) {
    room.style.transition = "none";
    room.style.opacity = roomOpacity;
  }
};

export const resetHudFlightStyle = (refs: ForegroundRefs) => {
  refs.flightLens.current = {
    dy: 0,
    originX: 0,
    originY: 0,
    scale: 1,
    visible: false,
  };
  for (const hudEl of [refs.hudCard.current, refs.dock.current]) {
    if (!hudEl) {
      continue;
    }
    hudEl.style.transition = "";
    hudEl.style.pointerEvents = "";
    hudEl.style.willChange = "";
    hudEl.style.transformOrigin = "";
    hudEl.style.transform = "";
    hudEl.style.opacity = "";
  }
  const backEl = refs.backButton.current;
  if (backEl) {
    backEl.style.transformOrigin = "";
    backEl.style.transition = "";
    backEl.style.pointerEvents = "";
    backEl.style.scale = "";
    backEl.style.willChange = "";
    backEl.style.transform = "";
    backEl.style.opacity = "";
  }
};

export const applyForegroundFlight = (
  refs: ForegroundRefs,
  ip: number,
  alt: number,
  ascentZ: number,
  pierceMist: number,
  vh: number
) => {
  const scale = Math.exp(1.65 * ip);
  const grow = scale - 1;
  const fade = clamp((ip - 0.58) / 0.42, 0, 1);
  const elemOpacity = 1 - fade * fade * (3 - 2 * fade);
  refs.transition.current = {
    ascentZ,
    cloudRush: pierceMist,
    ipadExtraPitch: -0.18 * ip,
    ipadOffsetX: -580 * grow,
    ipadOffsetY: -36 * grow,
    ipadOpacity: elemOpacity,
    ipadScale: scale,
    skyProgress: alt,
  };
  // The screen layer follows the iPad (`syncMossScreenLayer`) but not its
  // pitch, so its text leaves before the tilt shows.
  const hudFade = clamp(ip / 0.3, 0, 1);
  const hudEl = refs.hudCard.current;
  if (hudEl) {
    hudEl.style.transition = "none";
    hudEl.style.pointerEvents = "none";
    hudEl.style.opacity = (1 - hudFade * hudFade * (3 - 2 * hudFade)).toFixed(
      4
    );
  }
  // Close and the dock fly as one row: scaled about its centre and moved down.
  const btnDy = 220 * grow;
  const btnScale = 1 + 0.8 * grow;
  const [rawDockLens, rawBackLens] = refs.glassLenses.current;
  const row = getRowBox([rawDockLens, rawBackLens]);
  const originX = row?.originX ?? 0;
  const originY = row?.originY ?? 0;
  const stillOnScreen =
    row !== null && originY + (row.top - originY) * btnScale + btnDy < vh;
  refs.flightLens.current = {
    dy: btnDy,
    originX,
    originY,
    scale: btnScale,
    visible: elemOpacity > 0.01 && stillOnScreen,
  };
  const transform = `translate3d(0, ${btnDy.toFixed(2)}px, 0) scale(${btnScale.toFixed(4)})`;
  const controls = [
    [refs.backButton.current, rawBackLens],
    [refs.dock.current, rawDockLens],
  ] as const;
  for (const [el, lens] of controls) {
    if (!el) {
      continue;
    }
    el.style.transition = "none";
    el.style.pointerEvents = "none";
    el.style.scale = "1";
    el.style.willChange = "transform, opacity";
    el.style.transformOrigin = lens
      ? `${(originX - lens.x).toFixed(2)}px ${(originY - lens.y).toFixed(2)}px`
      : "";
    el.style.transform = transform;
    el.style.opacity = elemOpacity.toFixed(4);
  }
};
