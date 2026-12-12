import type {
  Rect,
  WaveStyle,
} from "@/components/liquid-glass/glass-wave-model";
import type { WaveRenderer } from "@/components/liquid-glass/glass-wave-renderer";
import { clamp } from "./playground-sweep-palette";
import { pictureOf } from "./playground-sweep-snapshot";

/** The popover's corner radius (`GlassPopoverContent`). */
const CORNER_PX = 26;
/** The screen the wave was tuned on, as Sweep scales it: 393 × 852 points. */
const PHONE = 393 * 852;

interface SweepLayoutOptions {
  canvas: HTMLCanvasElement;
  from?: Element | null;
  heading: number;
  list: HTMLElement;
  oldBox: DOMRect;
  oldPicture: HTMLCanvasElement;
  popover: HTMLElement;
  renderer: WaveRenderer;
  scale: number;
  style: WaveStyle;
}

interface LaidOut {
  box: DOMRect;
  k: number;
  source: Rect;
}

/** What the layout shares with the frame loop. */
export interface SweepLayoutState {
  /** The popover's box when the pictures were last laid out, and its scale. */
  laidOut: LaidOut | null;
  /** How much of the old controls shows, fading to `OLD_GHOST`. */
  oldShown: number;
}

export const createSweepLayout = ({
  canvas,
  from,
  heading,
  list,
  oldBox,
  oldPicture,
  popover,
  renderer,
  scale,
  style,
}: SweepLayoutOptions) => {
  const state: SweepLayoutState = { laidOut: null, oldShown: 1 };
  /**
   * The new controls, shown for the picture's sake only, within this task.
   * Taken again as the wave runs: the remounted sliders paint their tracks
   * in a later frame, and icons load after their first draw.
   */
  const retakeNew = (box: DOMRect, k: number) => {
    const { opacity } = list.style;
    list.style.opacity = "";
    const next = pictureOf(list, box, scale);
    list.style.opacity = opacity;
    renderer.setScreen(
      next,
      box.width / k,
      box.height / k,
      style.blur,
      "revealed"
    );
  };

  const oldFrame = document.createElement("canvas");
  /**
   * The old controls, where they were (the popover is anchored at its foot,
   * so a change of height moves its top), at `oldShown`.
   */
  const placeOld = (box: DOMRect, k: number) => {
    oldFrame.width = canvas.width;
    oldFrame.height = canvas.height;
    const context = oldFrame.getContext("2d");
    if (context) {
      context.globalAlpha = state.oldShown;
      context.drawImage(
        oldPicture,
        (oldBox.left - box.left) * scale,
        (oldBox.top - box.top) * scale
      );
    }
    renderer.setScreen(
      oldFrame,
      box.width / k,
      box.height / k,
      style.blur,
      "content"
    );
  };

  const layOut = () => {
    const box = popover.getBoundingClientRect();
    if (
      state.laidOut &&
      Math.abs(state.laidOut.box.top - box.top) < 0.5 &&
      Math.abs(state.laidOut.box.height - box.height) < 0.5 &&
      Math.abs(state.laidOut.box.width - box.width) < 0.5
    ) {
      return state.laidOut;
    }
    // One scale for the whole wave, from the taller of the two panels: the
    // height glides while it runs.
    const k = clamp(
      Math.sqrt((box.width * Math.max(oldBox.height, heading)) / PHONE),
      0.6,
      2.2
    );
    const width = box.width / k;
    const height = box.height / k;
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    style.cornerRadius = CORNER_PX / k;
    placeOld(box, k);
    retakeNew(box, k);
    renderer.setSize(width, height);
    const pressed = from?.isConnected ? from.getBoundingClientRect() : null;
    const source: Rect = pressed
      ? {
          h: pressed.height / k,
          w: pressed.width / k,
          x: (pressed.left - box.left) / k,
          y: (pressed.top - box.top) / k,
        }
      : { h: 40 / k, w: 40 / k, x: box.width / k - 40 / k, y: height };
    state.laidOut = { box, k, source };
    return state.laidOut;
  };
  return { layOut, placeOld, retakeNew, state };
};
