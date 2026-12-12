import type { RefObject } from "react";
import { isLampPaused, setLampFlare } from "@/components/lighting/desk-lamp";
import { ORB_Y, PLASMA_LAMP, PLASMA_LIGHT } from "./charge-config";

export const createPlasmaLayer = (
  bodyRef: RefObject<HTMLDivElement | null>,
  width: number,
  height: number
) => {
  let layer: HTMLDivElement | undefined;
  let written = "";
  const remove = () => {
    layer?.remove();
    layer = undefined;
    written = "";
  };
  const write = (
    plasma: { energy: number; x: number },
    pulse: number,
    light: number,
    obscured: boolean
  ) => {
    const button = bodyRef.current?.parentElement;
    const host = button?.closest<HTMLElement>(
      ".canvas-entrance-item"
    )?.parentElement;
    if (obscured || light < 0.01 || !(button && host)) {
      remove();
      setLampFlare(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const zoom = rect.width / width;
    if (!(zoom > 0)) {
      return;
    }
    if (isLampPaused()) {
      setLampFlare(null);
    } else {
      setLampFlare({
        brightness: plasma.energy ** PLASMA_LAMP.curve * pulse,
        weight: PLASMA_LAMP.weight * plasma.energy ** PLASMA_LAMP.curve,
        x: rect.left + plasma.x * zoom,
        y: rect.top + height * ORB_Y * zoom,
      });
    }
    if (!layer) {
      const { radiusPx } = PLASMA_LIGHT;
      layer = document.createElement("div");
      layer.setAttribute("aria-hidden", "true");
      Object.assign(layer.style, {
        background: PLASMA_LIGHT.gradient,
        height: `${radiusPx * 2}px`,
        left: "0",
        opacity: "0",
        pointerEvents: "none",
        position: "absolute",
        top: "0",
        width: `${radiusPx * 2}px`,
        willChange: "transform, opacity",
        zIndex: "99999",
      });
      host.append(layer);
    }
    const { radiusPx } = PLASMA_LIGHT;
    const hostRect = host.getBoundingClientRect();
    const x = (rect.left - hostRect.left) / zoom + plasma.x - radiusPx;
    const y = (rect.top - hostRect.top) / zoom + height * ORB_Y - radiusPx;
    const opacity = Math.min(1, light * PLASMA_LIGHT.opacity).toFixed(3);
    const transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const next = `${opacity} ${transform}`;
    if (next !== written) {
      layer.style.opacity = opacity;
      layer.style.transform = transform;
      written = next;
    }
  };
  return { isActive: () => Boolean(layer), remove, write };
};
