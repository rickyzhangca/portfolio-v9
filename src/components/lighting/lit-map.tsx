import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { deskLampAtom } from "@/context/atoms";
import { getLiveCasterHeight } from "./desk-proxies";
import { LAMP_LIFT, LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";
import { runLitSurface } from "./lit-surface";

/** Overhang past the folded map edges for lifted-tent shadow and cut-edge rim. */
const MAP_MARGIN = 12;
const MAP_RADIUS = 1;

/**
 * Lights the folded Tiny Toronto street map cover with its Cycles-baked
 * accordion crease, tent-lift, and AO/translucency maps. Lazy-loads the
 * renderer, shader, and lossless crease texture only when the lamp is on.
 */
const LitMap = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isReady, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }

    const readReceiverHeight = () => {
      const caster =
        element.closest<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`) ??
        element.querySelector<HTMLElement>(
          `:scope > [${LAMP_SHADOW_ATTRIBUTE}]`
        );
      const base = caster
        ? (Number(caster.getAttribute(LAMP_SHADOW_ATTRIBUTE)) || 0) + 0.8
        : LAMP_LIFT.card + 0.8;
      return getLiveCasterHeight(caster, base);
    };

    return runLitSurface({
      attach: async (signal) => {
        const { attachMap } = await import("./map-renderer");
        return attachMap(canvas, signal);
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) =>
        surface.render({
          height,
          intensity,
          light,
          margin: MAP_MARGIN,
          pixelHeight: Math.round((height + MAP_MARGIN * 2) * pixelScale),
          pixelWidth: Math.round((width + MAP_MARGIN * 2) * pixelScale),
          radius: MAP_RADIUS,
          receiverZ: readReceiverHeight(),
          rig,
          shadows,
          width,
        }),
      element,
      holdsEntrance: true,
      label: "Streetmap lighting",
      // The cover's 2x image needs no more.
      maxPixelScale: 2,
      motionScale: 0.5,
      onReady: () => setReady(true),
      overhang: MAP_MARGIN,
      receiverHeight: readReceiverHeight,
      // Lit before it scrolls in: otherwise it showed the bright cover image
      // and dimmed into the night only once in view.
      warmOffscreen: true,
    });
  }, []);

  return (
    <canvas
      className="pointer-events-none absolute z-10"
      ref={canvasRef}
      style={{
        height: `calc(100% + ${MAP_MARGIN * 2}px)`,
        left: -MAP_MARGIN,
        opacity: isReady ? 1 : 0,
        top: -MAP_MARGIN,
        transition: isReady ? "opacity 0.3s ease-out 0.35s" : "none",
        width: `calc(100% + ${MAP_MARGIN * 2}px)`,
      }}
    />
  );
};

/** Folded streetmap Cycles crease lighting, mounted only while the lamp is on. */
export const MapLighting = () => {
  const isLampOn = useAtomValue(deskLampAtom);
  return isLampOn ? <LitMap /> : null;
};
