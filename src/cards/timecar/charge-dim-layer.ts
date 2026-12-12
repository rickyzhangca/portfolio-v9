import type { RefObject } from "react";
import { DIM_SIZE_PX, DIM_STOPS, ROOM_DIM } from "./charge-config";

const getDitherUrl = () => {
  const tile = document.createElement("canvas");
  tile.width = 64;
  tile.height = 64;
  const tileContext = tile.getContext("2d");
  if (!tileContext) {
    return "";
  }
  const pixels = tileContext.createImageData(64, 64);
  const [red, green, blue] = ROOM_DIM.rgb;
  for (let index = 0; index < pixels.data.length; index += 4) {
    pixels.data[index] = red;
    pixels.data[index + 1] = green;
    pixels.data[index + 2] = blue;
    pixels.data[index + 3] = Math.floor(Math.random() * 5);
  }
  tileContext.putImageData(pixels, 0, 0);
  return `url(${tile.toDataURL()})`;
};

const getDimGradient = () => {
  const { clearPx, fullPx, rgb } = ROOM_DIM;
  const stops: string[] = [];
  for (let index = 0; index <= DIM_STOPS; index += 1) {
    const share = index / DIM_STOPS;
    const eased = share * share * (3 - 2 * share);
    const radius = clearPx + (fullPx - clearPx) * share;
    stops.push(
      `rgba(${rgb.join(", ")}, ${eased.toFixed(4)}) ${radius.toFixed(1)}px`
    );
  }
  return `radial-gradient(circle at 50% 50%, ${stops.join(", ")})`;
};

export const createDimLayer = (
  bodyRef: RefObject<HTMLDivElement | null>,
  width: number
) => {
  let layer: HTMLDivElement | undefined;
  let flat: HTMLDivElement | undefined;
  let wrapper: HTMLElement | undefined;
  let written = "";
  const raise = (raised: boolean) => {
    if (!raised) {
      if (wrapper) {
        delete wrapper.dataset.timeTravel;
      }
      wrapper = undefined;
      return;
    }
    if (wrapper) {
      return;
    }
    const current = bodyRef.current?.parentElement?.closest<HTMLElement>(
      ".canvas-entrance-item"
    );
    if (current) {
      current.dataset.timeTravel = "";
      wrapper = current;
    }
  };
  const ensure = () => {
    if (layer) {
      return layer;
    }
    const button = bodyRef.current?.parentElement;
    const item = button?.closest<HTMLElement>(".canvas-entrance-item");
    const host = item?.parentElement;
    if (!(button && item && host)) {
      return;
    }
    const rect = button.getBoundingClientRect();
    const zoom = rect.width / width;
    if (!(zoom > 0)) {
      return;
    }
    const hostRect = host.getBoundingClientRect();
    const x = (rect.left + rect.width / 2 - hostRect.left) / zoom;
    const y = (rect.top + rect.height / 2 - hostRect.top) / zoom;
    const next = document.createElement("div");
    next.setAttribute("aria-hidden", "true");
    const dither = getDitherUrl();
    Object.assign(next.style, {
      background: dither ? `${dither}, ${getDimGradient()}` : getDimGradient(),
      height: `${DIM_SIZE_PX}px`,
      left: `${x - DIM_SIZE_PX / 2}px`,
      opacity: "0",
      pointerEvents: "none",
      position: "absolute",
      top: `${y - DIM_SIZE_PX / 2}px`,
      width: `${DIM_SIZE_PX}px`,
      willChange: "opacity, transform",
      zIndex: "99998",
    });
    const nextFlat = document.createElement("div");
    nextFlat.setAttribute("aria-hidden", "true");
    Object.assign(nextFlat.style, {
      background: dither
        ? `${dither}, rgb(${ROOM_DIM.rgb.join(", ")})`
        : `rgb(${ROOM_DIM.rgb.join(", ")})`,
      height: `${DIM_SIZE_PX}px`,
      left: `${x - DIM_SIZE_PX / 2}px`,
      opacity: "0",
      pointerEvents: "none",
      position: "absolute",
      top: `${y - DIM_SIZE_PX / 2}px`,
      width: `${DIM_SIZE_PX}px`,
      willChange: "opacity",
      zIndex: "99997",
    });
    host.append(nextFlat, next);
    layer = next;
    flat = nextFlat;
    written = "";
    return layer;
  };
  const remove = () => {
    layer?.remove();
    flat?.remove();
    layer = undefined;
    flat = undefined;
    written = "";
  };
  const write = (poolOpacity: number, flatOpacity: number, shift: number) => {
    const next = `${poolOpacity.toFixed(3)} ${flatOpacity.toFixed(3)} translate(${shift.toFixed(1)}px, 0)`;
    if (layer && next !== written) {
      layer.style.opacity = poolOpacity.toFixed(3);
      layer.style.transform = next.slice(next.indexOf("translate"));
      if (flat) {
        flat.style.opacity = flatOpacity.toFixed(3);
      }
      written = next;
    }
  };
  return { ensure, raise, remove, write };
};
