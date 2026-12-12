import { useEffect, useRef } from "react";
import type { RenderOverlays } from "@/lib/render-pass";
import {
  getEffectiveLampHeight,
  type LampPosition,
  subscribeLamp,
} from "./desk-lamp";
import { getDeskProxies } from "./desk-proxies";
import { watchGpuFrames } from "./gpu-frame-probe";
import { drawProxy } from "./render-overlay-proxies";
import { drawLight, drawRig, type LoopStatus } from "./render-overlay-rig";
import { drawSurfaces, FLASH_MS } from "./render-overlay-surfaces";

/** How long without a lamp frame before the loop reads as asleep. */
const IDLE_AFTER_MS = 250;
/** How often the status label is checked. */
const STATUS_INTERVAL_MS = 200;
/** Frames counted for the live rate. */
const RATE_WINDOW_MS = 1000;
/**
 * Only the desk's own surfaces: the lit cards inside the camera's scene and
 * the canvases the lamp keeps out of the glass's picture (the shadow plane,
 * the lit MacBook). The playground's own glass draws with WebGL2 too.
 */
const isDeskSurface = (canvas: HTMLCanvasElement) =>
  canvas.hasAttribute("data-glass-skip") ||
  canvas.closest(".react-transform-component") !== null;

interface RenderOverlayProps {
  overlays: RenderOverlays;
}

/**
 * The Render tab's overlays, on one canvas over the desk, any together:
 * - Proxies: every caster the lamp knows (`desk-proxies`) as its box, the
 *   column its height throws and where top and bottom land on the desk.
 * - Light rig: the falloff, the softbox and the horizon strip.
 * - Redraws: each GPU surface flashing as it presents a frame.
 * - Resolution: each GPU surface's pixels per screen pixel.
 * Under any of them, the light's crosshair, its height and the lamp loop's
 * state (live with its rate, or idle). The overlay never wakes the loop: it
 * draws in the lamp's own frames, after a surface presents, and from a timer
 * when the loop's state changes, and only ever changes this canvas's
 * pixels, since a DOM mutation would wake the loop it reports on.
 */
export const RenderOverlay = ({ overlays }: RenderOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlaysRef = useRef(overlays);
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    overlaysRef.current = overlays;
    redrawRef.current?.();
  }, [overlays]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!(canvas && context)) {
      return;
    }
    const frames: number[] = [];
    const presented = new Map<HTMLCanvasElement, number>();
    let proxyCount = 0;
    let lastLight: LampPosition | null = null;
    let shownStatus = "";
    let scheduled = 0;

    const readStatus = (): LoopStatus => {
      const now = performance.now();
      while (frames.length && (frames[0] ?? 0) < now - RATE_WINDOW_MS) {
        frames.shift();
      }
      const isIdle = now - (frames.at(-1) ?? 0) > IDLE_AFTER_MS;
      const parts = [
        isIdle ? "idle" : "live",
        `${isIdle ? 0 : frames.length} fps`,
        `${proxyCount} proxies`,
      ];
      if (overlaysRef.current.redraws) {
        let recent = 0;
        for (const time of presented.values()) {
          if (now - time < FLASH_MS) {
            recent += 1;
          }
        }
        parts.push(`${recent} redrawing`);
      }
      return { isIdle, text: parts.join(" · ") };
    };

    const draw = () => {
      const now = performance.now();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(window.innerWidth * dpr);
      const height = Math.round(window.innerHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const { proxies: showProxies, rig } = overlaysRef.current;
      const fading = drawSurfaces(context, presented, overlaysRef.current, now);
      const lampHeight = getEffectiveLampHeight();
      const proxies = getDeskProxies().filter(
        (proxy) => !proxy.planeOnly && proxy.opacity > 0.01
      );
      proxyCount = proxies.length;
      if (lastLight) {
        if (rig) {
          drawRig(context, lastLight, lampHeight);
        }
        if (showProxies) {
          for (const proxy of proxies) {
            drawProxy(context, proxy, lastLight, lampHeight);
          }
        }
        const status = readStatus();
        shownStatus = status.text;
        drawLight(context, lastLight, lampHeight, status);
      }
      if (fading) {
        schedule();
      }
    };

    const runScheduled = () => {
      scheduled = 0;
      draw();
    };
    const schedule = () => {
      scheduled ||= requestAnimationFrame(runScheduled);
    };
    redrawRef.current = schedule;

    const unsubscribe = subscribeLamp((lamp) => {
      frames.push(performance.now());
      lastLight = { x: lamp.x, y: lamp.y };
      return draw;
    }, "late");

    const unwatch = watchGpuFrames((surface) => {
      if (!isDeskSurface(surface)) {
        return;
      }
      presented.set(surface, performance.now());
      if (overlaysRef.current.redraws || overlaysRef.current.resolution) {
        schedule();
      }
    });

    // Once the loop sleeps no frame comes to say so: check on a timer.
    const interval = window.setInterval(() => {
      if (readStatus().text !== shownStatus) {
        schedule();
      }
    }, STATUS_INTERVAL_MS);
    window.addEventListener("resize", schedule);

    return () => {
      redrawRef.current = null;
      unsubscribe();
      unwatch();
      cancelAnimationFrame(scheduled);
      window.clearInterval(interval);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <canvas
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
      data-glass-skip=""
      data-render-overlay=""
      ref={canvasRef}
    />
  );
};
