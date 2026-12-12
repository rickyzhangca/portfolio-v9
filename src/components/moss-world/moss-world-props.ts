import type { RefObject } from "react";

export interface MossWorldProps {
  /** Live desk container transformed during cloud ascent/descent transitions. */
  canvasWindow?: RefObject<HTMLDivElement | null>;
  /** True once the ascent cloud layer has covered the desk underneath. */
  deskHidden?: boolean;
  initialIndex: number;
  /** Called once clouds cover the desk during takeoff so the desk can hide/pause. */
  onAscentComplete?: () => void;
  /** Called as soon as landing descent begins so the desk reveals underneath. */
  onDescentStart?: () => void;
  onFirstFrame?: (bitmap: ImageBitmap) => void;
  onRequestClose: (
    beforeScreen: TexImageSource | null,
    origin: { x: number; y: number }
  ) => void;
}
