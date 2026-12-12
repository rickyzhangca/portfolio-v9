import { useEffect, useRef } from "react";
import {
  DESIGN_HEIGHT,
  type GlassView,
  getGlassEngine,
} from "@/components/liquid-glass/engine";
import { GlassStyles } from "@/components/liquid-glass/glass-layer";
import {
  BUTTON_PX,
  CANVAS_HEIGHT,
  CLOSE_PAD_X,
  DARK_TINT,
  PAD_TOP,
  PAD_X,
  REST_HEIGHT_PX,
  ROOM_SURFACE,
  UNIT,
} from "./room-button-glass-constants";
import { paintRoomScene } from "./room-button-glass-paint";
import type {
  RoomGlassButtonId,
  RoomGlassScene,
} from "./room-button-glass-types";

interface RoomButtonGlassProps {
  id: RoomGlassButtonId;
  scene: RoomGlassScene;
}

/**
 * Untinted, frost-free Liquid Glass layer for a time-machine room control.
 * Registers a live `GlassView` directly with the shared WebGL2 glass engine
 * and paints from `scene` so refraction and rim mirror follow every camera
 * frame at display rate and sleep completely at rest.
 */
export const RoomButtonGlass = ({ id, scene }: RoomButtonGlassProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    const engine = getGlassEngine();
    if (!(canvas && host && ctx && engine)) {
      return;
    }

    let ready = false;
    let lastPaintedVersion = -1;
    let lastBackWidth = 0;
    let lastBackHeight = 0;
    const padX = id === "close" ? CLOSE_PAD_X : PAD_X;
    const canvasWidth = BUTTON_PX + padX * 2;

    const view: GlassView = {
      button: false,
      canvas,
      ctx,
      dirty: true,
      drawn: () => {
        if (ready) {
          return;
        }
        ready = true;
        host.dataset.glassReady = "";
      },
      lens: () => {
        const button = scene.buttons[id];
        if (!button.visible) {
          return null;
        }
        const originX = button.x - padX;
        const originY = button.y - PAD_TOP;
        return {
          bevel: DESIGN_HEIGHT * 0.42,
          bodyX: 0,
          color: DARK_TINT,
          cursorLight: true,
          cx: padX + BUTTON_PX / 2,
          cy: PAD_TOP + BUTTON_PX / 2,
          edgeClear: 0.2,
          height: CANVAS_HEIGHT,
          hx: button.hx ?? BUTTON_PX / 2,
          hy: BUTTON_PX / 2,
          left: -padX - host.clientLeft,
          pointerLight: true,
          radius: 999,
          reflection: {
            height: REST_HEIGHT_PX,
            live: true,
            paint: (around, reach) => {
              paintRoomScene(
                around,
                scene,
                originX,
                originY,
                -reach,
                -reach,
                canvasWidth + reach * 2,
                CANVAS_HEIGHT + reach * 2
              );
            },
          },
          refraction: {
            blur: 0,
            blurCenter: 0,
            blurEdge: 0,
            dispersion: 0.12,
            frost: 0,
            magnify: 0,
            paint: (back) => {
              const target = back.canvas;
              if (
                lastPaintedVersion === scene.version &&
                lastBackWidth === target.width &&
                lastBackHeight === target.height
              ) {
                return false;
              }
              lastPaintedVersion = scene.version;
              lastBackWidth = target.width;
              lastBackHeight = target.height;
              paintRoomScene(
                back,
                scene,
                originX,
                originY,
                0,
                0,
                canvasWidth,
                CANVAS_HEIGHT
              );
              return true;
            },
            refract: 44,
          },
          scale: 1,
          screenX: button.x + BUTTON_PX / 2,
          screenY: button.y + BUTTON_PX / 2,
          shadow: 0.12 * 0.55,
          shadowOffset: 22 * 0.5,
          shadowSoftness: 34 * 0.6,
          strength: 1,
          surface: ROOM_SURFACE,
          top: -PAD_TOP - host.clientTop,
          tune: { mirror: 1 },
          unit: UNIT,
          width: canvasWidth,
        };
      },
      lost: () => {
        ready = false;
        lastPaintedVersion = -1;
        delete host.dataset.glassReady;
      },
      step: () => false,
      visible: scene.buttons[id].visible,
    };

    scene.registerView(id, view);
    engine.add(view);

    return () => {
      scene.registerView(id, null);
      engine.remove(view);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete host.dataset.glassReady;
    };
  }, [id, scene]);

  return (
    <>
      <GlassStyles />
      <canvas
        aria-hidden
        ref={canvasRef}
        style={{
          height: 0,
          maxWidth: "none",
          pointerEvents: "none",
          position: "absolute",
          width: 0,
          zIndex: -1,
        }}
      />
    </>
  );
};

export { createRoomGlassScene } from "./room-button-glass-scene";
export type {
  RoomButtonFrame,
  RoomGlassButtonId,
  RoomGlassScene,
  RoomWindowFrame,
} from "./room-button-glass-types";
