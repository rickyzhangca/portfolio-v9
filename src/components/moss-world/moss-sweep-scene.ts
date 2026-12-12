import {
  defaultStyle,
  duration,
  makeParticles,
  newFront,
} from "@/components/liquid-glass/glass-wave-model";
import type { DotBuffer } from "@/components/liquid-glass/glass-wave-renderer";
import { DEFAULT_SOURCE_PX } from "./moss-sweep-shared";
import { applyMossSweepStyle } from "./moss-sweep-style";
import type { MossSweepDirection, MossSweepOptions } from "./moss-sweep-types";

export const skipSweep = ({
  maskElement,
  onDone,
  onRevealLive,
}: MossSweepOptions): void => {
  if (maskElement) {
    maskElement.style.clipPath = "";
  }
  onRevealLive?.();
  onDone?.();
};

export const createSweepScene = (
  direction: MossSweepDirection,
  sourceSize: MossSweepOptions["sourceSize"]
) => {
  const style = defaultStyle("center");
  applyMossSweepStyle(style, direction);
  const totalSeconds = duration(style);
  const particles = makeParticles(style);
  const dots: DotBuffer = {
    count: 0,
    data: new Float32Array(particles.length * 3),
  };
  const front = newFront();
  const spot = { a: 0, x: 0, y: 0 };

  const srcW = Math.max(12, sourceSize?.width ?? DEFAULT_SOURCE_PX);
  const srcH = Math.max(12, sourceSize?.height ?? DEFAULT_SOURCE_PX);

  return { dots, front, particles, spot, srcH, srcW, style, totalSeconds };
};
