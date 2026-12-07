import { useEffect, useRef } from "react";
import { type CarGlow, createCarGlow } from "./car-glow";
import type { CarMaps } from "./car-renderer";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import { runLitSurface } from "./lit-surface";

/** Room around the car for its shadow, in local px (covers extended Nocturne reach). */
const SHADOW_MARGIN = 96;
/** How high the car's surfaces sit above the desk, on average, in local px. */
const SURFACE_HEIGHT = 24;
const NO_GLOW = createCarGlow();

interface LitCarProps {
  /** The car's own lights, which its effect writes every frame. */
  glow?: CarGlow;
  maps: CarMaps;
  onFail: () => void;
  onReady: () => void;
  /** False while departing, away in the time machine, or returning. */
  parked?: boolean;
}

/**
 * Draws the toy time machine with WebGPU under the desk lamp: its photo
 * relit from its normals and surface maps, so highlights slide over the
 * steel and glass as the lamp moves, and its shadow. The DOM image under it
 * stays for alt text and gives way once this has drawn.
 */
export const LitCar = ({
  glow,
  maps,
  onFail,
  onReady,
  parked = true,
}: LitCarProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const callbacksRef = useRef({ onFail, onReady });
  const parkedRef = useRef(parked);

  useEffect(() => {
    callbacksRef.current = { onFail, onReady };
  }, [onFail, onReady]);

  useEffect(() => {
    parkedRef.current = parked;
    wakeLamp();
  }, [parked]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }
    let failed = false;
    const fail = () => {
      // The DOM car stays underneath and shows again.
      if (!failed) {
        failed = true;
        callbacksRef.current.onFail();
      }
    };
    const unregisterCaster = registerDeskCaster(element, () =>
      parkedRef.current
        ? {
            bottomZ: 0,
            depth: 1.1,
            insetX: 6,
            insetY: 12,
            // Keep the car's own pixel-accurate alpha silhouette shadow in
            // car-shader.wgsl instead of a rectangular box proxy on DeskShadowPlane.
            planeOwned: false,
            radius: 22,
            restZ: SURFACE_HEIGHT,
            shape: "box",
            topZ: SURFACE_HEIGHT,
          }
        : null
    );

    const stop = runLitSurface({
      attach: async (signal) => {
        const { attachCar } = await import("./car-renderer");
        return attachCar(canvas, maps, signal);
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) => {
        const canvasWidth = width + SHADOW_MARGIN * 2;
        const canvasHeight = height + SHADOW_MARGIN * 2;
        const lights = (glow ?? NO_GLOW).lights.map((own) => ({
          ...own,
          x: own.x + SHADOW_MARGIN,
          y: own.y + SHADOW_MARGIN,
        })) as CarGlow["lights"];
        surface.render({
          drawBodyShadow: true,
          glow: lights,
          height: canvasHeight,
          intensity,
          light: {
            x: light.x + SHADOW_MARGIN,
            y: light.y + SHADOW_MARGIN,
            z: light.z,
          },
          pixelHeight: Math.round(canvasHeight * pixelScale),
          pixelWidth: Math.round(canvasWidth * pixelScale),
          rect: [SHADOW_MARGIN, SHADOW_MARGIN, width, height],
          rig: {
            ...rig,
            pointLamp: {
              x: rig.pointLamp.x + SHADOW_MARGIN,
              y: rig.pointLamp.y + SHADOW_MARGIN,
              z: rig.pointLamp.z,
            },
            stripA: {
              x: rig.stripA.x + SHADOW_MARGIN,
              y: rig.stripA.y + SHADOW_MARGIN,
              z: rig.stripA.z,
            },
            stripB: {
              x: rig.stripB.x + SHADOW_MARGIN,
              y: rig.stripB.y + SHADOW_MARGIN,
              z: rig.stripB.z,
            },
          },
          shadows,
          surfaceHeight: SURFACE_HEIGHT,
          width: canvasWidth,
        });
      },
      element,
      holdsEntrance: true,
      label: "Time machine lighting",
      onFail: fail,
      onReady: () => callbacksRef.current.onReady(),
      overhang: SHADOW_MARGIN,
      receiverHeight: SURFACE_HEIGHT,
      // A change in the car's own lights or trip state redraws it.
      step: () => [
        parkedRef.current ? 1 : 0,
        ...(glow
          ? glow.lights.flatMap((light) =>
              light.intensity > 0
                ? [light.intensity * 20, light.x / 4, light.y / 4]
                : [0, 0, 0]
            )
          : []),
      ],
      // Lit before it drives into view, rather than dimming once on screen.
      warmOffscreen: true,
    });
    return () => {
      unregisterCaster();
      stop();
    };
  }, [glow, maps]);

  return (
    <canvas
      className="pointer-events-none absolute"
      ref={canvasRef}
      style={{
        height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
        left: -SHADOW_MARGIN,
        top: -SHADOW_MARGIN,
        width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
