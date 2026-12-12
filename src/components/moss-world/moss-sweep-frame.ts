import {
  type Front,
  type Particle,
  particleAt,
  type Rect,
  rimLumps,
  type WaveStyle,
} from "@/components/liquid-glass/glass-wave-model";
import type {
  DotBuffer,
  WaveRenderer,
} from "@/components/liquid-glass/glass-wave-renderer";
import { LIVE_RELEASE_PT } from "./moss-sweep-shared";

export const renderSweepFrame = (
  renderer: WaveRenderer,
  front: Front,
  style: WaveStyle,
  frameInfo: {
    handedBack: boolean;
    heightPt: number;
    progress: number;
    totalSeconds: number;
    widthPt: number;
  },
  particles: Particle[],
  source: Rect,
  spot: { a: number; x: number; y: number },
  dots: DotBuffer
): void => {
  const { handedBack, heightPt, progress, totalSeconds, widthPt } = frameInfo;
  let count = 0;
  for (const particle of particles) {
    particleAt(particle, front, source, style, spot);
    if (spot.a <= 0.002) {
      continue;
    }
    dots.data[count * 3] = spot.x;
    dots.data[count * 3 + 1] = spot.y;
    dots.data[count * 3 + 2] =
      Math.floor(particle.size * 10) + Math.min(spot.a, 0.999);
    count += 1;
  }
  dots.count = count;

  renderer.setBlur(style.blur);
  renderer.render(
    front,
    style,
    rimLumps(
      progress * totalSeconds,
      widthPt,
      heightPt,
      style.cornerRadius,
      style.rimPulse
    ),
    dots,
    handedBack
      ? {
          floor: 0,
          gain: 1,
          release: 0,
          round: false,
          same: false,
        }
      : {
          floor: 0,
          gain: 1,
          release: LIVE_RELEASE_PT,
          round: false,
          same: false,
        }
  );
};
