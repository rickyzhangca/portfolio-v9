import type {
  Rect,
  WaveStyle,
} from "@/components/liquid-glass/glass-wave-model";
import type { WaveRenderer } from "@/components/liquid-glass/glass-wave-renderer";
import {
  clamp,
  MAX_WAVE_DPR,
  PHONE_AREA,
  VIEWPORT_CORNER_PX,
} from "./moss-sweep-shared";

export interface SweepLayoutContext {
  beforeScreen: TexImageSource | null | undefined;
  canvas: HTMLCanvasElement;
  getCurrentAfter: () => TexImageSource | null;
  isHandedBack: () => boolean;
  origin: { x: number; y: number };
  renderer: WaveRenderer;
  srcH: number;
  srcW: number;
  style: WaveStyle;
}

export interface SweepLayout {
  heightPt: number;
  k: number;
  source: Rect;
  vh: number;
  vw: number;
  widthPt: number;
}

export const createSweepLayOut = (ctx: SweepLayoutContext) => {
  const { beforeScreen, canvas, origin, renderer, srcH, srcW, style } = ctx;
  let laidOut: SweepLayout | null = null;

  const layOut = () => {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    if (
      laidOut &&
      Math.abs(laidOut.vw - vw) < 0.5 &&
      Math.abs(laidOut.vh - vh) < 0.5
    ) {
      return laidOut;
    }

    const maxTex = Math.max(1024, renderer.maxTextureSize || 4096);
    const desiredDpr = Math.min(MAX_WAVE_DPR, window.devicePixelRatio || 1);
    const maxAllowedDpr = Math.min(maxTex / vw, maxTex / vh);
    const dpr = Math.max(0.5, Math.min(desiredDpr, maxAllowedDpr));

    const k = clamp(Math.sqrt((vw * vh) / PHONE_AREA), 0.75, 2.2);
    const widthPt = vw / k;
    const heightPt = vh / k;

    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    style.cornerRadius = VIEWPORT_CORNER_PX / k;

    renderer.setSize(widthPt, heightPt);
    if (!ctx.isHandedBack()) {
      if (beforeScreen) {
        renderer.setScreen(
          beforeScreen,
          widthPt,
          heightPt,
          style.blur,
          "content"
        );
      } else {
        renderer.clearScreen("content");
      }
      const currentAfter = ctx.getCurrentAfter();
      if (currentAfter) {
        renderer.setScreen(
          currentAfter,
          widthPt,
          heightPt,
          style.blur,
          "revealed"
        );
      } else {
        renderer.clearScreen("revealed");
      }
    }

    const source: Rect = {
      h: srcH / k,
      w: srcW / k,
      x: (origin.x - srcW / 2) / k,
      y: (origin.y - srcH / 2) / k,
    };

    laidOut = { heightPt, k, source, vh, vw, widthPt };
    return laidOut;
  };

  return { getLaidOut: () => laidOut, layOut };
};
