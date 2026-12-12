import type { RefObject } from "react";
import type { MossGlassLens, MossTransitionState } from "./moss-renderer-types";

interface FlightLens {
  dy: number;
  scale: number;
  visible: boolean;
}

interface ForegroundRefs {
  backButton: RefObject<HTMLButtonElement | null>;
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
  refs.flightLens.current = { dy: 0, scale: 1, visible: false };
  const hudEl = refs.hudCard.current;
  if (hudEl) {
    hudEl.style.transition = "";
    hudEl.style.pointerEvents = "";
    hudEl.style.willChange = "";
    hudEl.style.transformOrigin = "";
    hudEl.style.transform = "";
    hudEl.style.opacity = "";
  }
  const backEl = refs.backButton.current;
  if (backEl) {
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
  vw: number,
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
  const hudEl = refs.hudCard.current;
  if (hudEl) {
    hudEl.style.transition = "none";
    hudEl.style.pointerEvents = "none";
    hudEl.style.willChange = "transform, opacity";
    if (vw >= 900) {
      hudEl.style.transformOrigin = "left center";
      hudEl.style.transform = `translate3d(${(460 * grow).toFixed(2)}px, ${(-24 * grow).toFixed(2)}px, 0) scale(${(1 + 0.85 * grow).toFixed(4)})`;
    } else {
      hudEl.style.transformOrigin = "center top";
      hudEl.style.transform = `translate3d(0, ${(340 * grow).toFixed(2)}px, 0) scale(${(1 + 0.7 * grow).toFixed(4)})`;
    }
    hudEl.style.opacity = elemOpacity.toFixed(4);
  }
  const backEl = refs.backButton.current;
  const btnDy = 220 * grow;
  const btnScale = 1 + 0.8 * grow;
  const [, rawBackLens] = refs.glassLenses.current;
  const stillOnScreen =
    rawBackLens !== null &&
    rawBackLens.y + btnDy < vh + rawBackLens.height * btnScale;
  refs.flightLens.current = {
    dy: btnDy,
    scale: btnScale,
    visible: elemOpacity > 0.01 && stillOnScreen,
  };
  if (backEl) {
    backEl.style.transition = "none";
    backEl.style.pointerEvents = "none";
    backEl.style.scale = "1";
    backEl.style.willChange = "transform, opacity";
    backEl.style.transform = `translate3d(0, ${btnDy.toFixed(2)}px, 0) scale(${btnScale.toFixed(4)})`;
    backEl.style.opacity = elemOpacity.toFixed(4);
  }
};
