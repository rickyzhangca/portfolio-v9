import { waveFront } from "@/components/liquid-glass/glass-wave-model";
import { buildWaveClipPath } from "./moss-sweep-clip";
import { renderSweepFrame } from "./moss-sweep-frame";
import { createSweepLayOut } from "./moss-sweep-layout";
import {
  clamp,
  getSharedWaveRenderer,
  supportsWave,
  WAVE_SPEED,
} from "./moss-sweep-shared";
import { createSweepScene, skipSweep } from "./moss-sweep-scene";
import type { MossSweepHandle, MossSweepOptions } from "./moss-sweep-types";

/** Currently active wave controller, if any. */
let activeWave: { cancel: () => void } | null = null;

/** Cancels any in-flight Moss World sweep cleanly. */
export const cancelMossSweep = (): void => {
  activeWave?.cancel();
};

/**
 * Plays a full-viewport Liquid Glass distortion wave from `origin`.
 * Falls back gracefully when reduced motion is preferred or WebGL2 is unavailable.
 */
export const playMossSweep = (options: MossSweepOptions): MossSweepHandle => {
  activeWave?.cancel();

  const {
    afterScreen,
    beforeScreen,
    direction,
    maskElement,
    maskMode = "inside",
    onDone,
    onRevealLive,
    origin,
    sourceSize,
  } = options;

  const noopHandle: MossSweepHandle = {
    cancel: () => undefined,
    updateAfterScreen: () => undefined,
  };

  if (!supportsWave() || typeof document === "undefined") {
    skipSweep(options);
    return noopHandle;
  }

  const { canvas, renderer } = getSharedWaveRenderer();
  if (!renderer.ok || renderer.lost) {
    skipSweep(options);
    return noopHandle;
  }

  document.body.append(canvas);

  const { dots, front, particles, spot, srcH, srcW, style, totalSeconds } =
    createSweepScene(direction, sourceSize);

  let currentAfter: TexImageSource | null = afterScreen ?? null;
  const { getLaidOut, layOut } = createSweepLayOut({
    beforeScreen,
    canvas,
    getCurrentAfter: () => currentAfter,
    isHandedBack: () => handedBack,
    origin,
    renderer,
    srcH,
    srcW,
    style,
  });

  let rafId = 0;
  let stopped = false;
  let revealedLive = false;
  let handedBack = false;

  const triggerRevealLive = () => {
    if (revealedLive) {
      return;
    }
    revealedLive = true;
    onRevealLive?.();
  };

  const cleanup = (notifyDone: boolean) => {
    if (stopped) {
      return;
    }
    stopped = true;
    cancelAnimationFrame(rafId);
    if (maskElement && maskMode === "inside") {
      maskElement.style.clipPath = "";
    }
    renderer.clearScreen("content");
    renderer.clearScreen("revealed");
    renderer.clear();
    canvas.remove();
    if (activeWave === controller) {
      activeWave = null;
    }
    if (notifyDone) {
      triggerRevealLive();
      onDone?.();
    }
  };

  const controller = {
    cancel: () => cleanup(false),
  };
  activeWave = controller;

  const began = performance.now();

  const frame = (now: number) => {
    if (stopped) {
      return;
    }
    if (!canvas.isConnected || renderer.lost) {
      cleanup(true);
      return;
    }

    const progress = clamp(
      ((now - began) * WAVE_SPEED) / (totalSeconds * 1000)
    );
    if (progress >= 1) {
      cleanup(true);
      return;
    }

    const { heightPt, k, source, vh, vw, widthPt } = layOut();
    waveFront(progress, source, widthPt, heightPt, style, null, front);

    if (maskElement && !handedBack) {
      maskElement.style.clipPath = buildWaveClipPath(
        front,
        k,
        vw,
        vh,
        maskMode
      );
    }

    // Once the wave front crosses all viewport corners, clear both screens and
    // drop floor to 0 so the canvas turns 100% transparent over the live scene
    // while the glowing rim and floating particles finish shimmering out.
    if (front.hasCleared && !handedBack) {
      handedBack = true;
      if (maskElement) {
        maskElement.style.clipPath =
          maskMode === "inside" ? "" : "circle(0px at 0px 0px)";
      }
      triggerRevealLive();
      renderer.clearScreen("content");
      renderer.clearScreen("revealed");
    }

    renderSweepFrame(
      renderer,
      front,
      style,
      { handedBack, heightPt, progress, totalSeconds, widthPt },
      particles,
      source,
      spot,
      dots
    );

    rafId = requestAnimationFrame(frame);
  };

  frame(began);

  return {
    cancel: () => cleanup(false),
    updateAfterScreen: (source: TexImageSource) => {
      if (stopped || renderer.lost || handedBack) {
        return;
      }
      currentAfter = source;
      const laidOut = getLaidOut();
      if (laidOut) {
        renderer.setScreen(
          source,
          laidOut.widthPt,
          laidOut.heightPt,
          style.blur,
          "revealed"
        );
      }
    },
  };
};
