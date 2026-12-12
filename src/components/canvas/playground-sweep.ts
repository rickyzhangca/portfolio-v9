import { flushSync } from "react-dom";
import {
  defaultStyle,
  duration,
  lightStyle,
  makeParticles,
  newFront,
  waveFront,
  rimLumps,
} from "@/components/liquid-glass/glass-wave-model";
import type { DotBuffer } from "@/components/liquid-glass/glass-wave-renderer";
import { createSweepLayout } from "./playground-sweep-layout";
import { glideHeight } from "./playground-sweep-height";
import {
  clamp,
  DAY_COLORS,
  NIGHT_COLORS,
  paletteOf,
} from "./playground-sweep-palette";
import {
  collectDots,
  renderLook,
  supportsWave,
  waveRenderer,
} from "./playground-sweep-renderer";
import { pictureOf } from "./playground-sweep-snapshot";

export { prepareTabularFigures } from "./playground-sweep-snapshot";

/**
 * The playground turning between day and night in place: the kit's Sweep
 * (liquidglass.onemorethink.dev/docs/sweep), held to the popover. Sweep turns
 * a whole page; its wave is Jakub Antalik's Distortion Waves
 * (`glass-wave-model.ts`, `glass-wave-renderer.ts`, vendored), which draws in
 * any box. Here the box is the popover: a ring opens from the scheme button
 * that was pressed, first drawing the controls in towards it (`pull`,
 * `inhale`), then crossing them, bending and blurring them through its lens,
 * with the old controls ahead of the front and the new ones behind it, colour
 * on the front, a pale line, specks in its wake and colour left on the
 * popover's rim. The lens reads two pictures of the controls alone (the
 * kit's `drawDom`), taken before and after the change; the popover's frost
 * is in neither, so the live glass shows through them (the renderer keeps a
 * picture's alpha, a local change) and glides its tint with the desk.
 */

/** The most device pixels per CSS px a picture is taken at. */
const MOST_DPR = 2;
/** Frames between pictures of the new controls while the wave runs. */
const RETAKE_EVERY = 4;
/** The wave plays this much faster than Sweep's page-sized one. */
const SPEED = 2;
/**
 * The old controls fade to a ghost as the wave starts: they keep the old
 * rig's colours (a white tab pill, dark labels) on glass already turning,
 * and glared until the front swept them away. The ghost still bends.
 */
const OLD_GHOST = 0.22;
const OLD_FADE_MS = 200;

/**
 * The wave on screen, if any. A change while it runs stops it where it is
 * and starts a new one from the controls as they stand: the rim and specks
 * linger for seconds after the controls are back, and a switch then must
 * still turn the popover.
 */
let running: { stop: () => void } | null = null;

/**
 * Changes the colour scheme with the playground open. `change` must commit
 * the new scheme synchronously, the root's `dark` class included; it runs
 * inside `flushSync`. `from` is the control that was pressed: the ring opens
 * from under it. Without the popover, WebGL2 or motion it just changes.
 */
export const sweepPlayground = (change: () => void, from?: Element | null) => {
  const popover = document.querySelector<HTMLElement>(".playground-popover");
  const list = popover?.querySelector<HTMLElement>(
    ":scope > [data-glass-list]"
  );
  running?.stop();
  if (!(popover && list && supportsWave())) {
    change();
    return;
  }
  const { canvas, renderer } = waveRenderer();
  if (!renderer.ok) {
    change();
    return;
  }
  const root = document.documentElement;
  const wasNight = root.classList.contains("dark");
  const scale = Math.min(MOST_DPR, window.devicePixelRatio || 1);
  const oldBox = popover.getBoundingClientRect();
  const oldPicture = pictureOf(list, oldBox, scale);

  flushSync(change);

  // Auto that lands on the rig already showing changes nothing to turn.
  const isNight = root.classList.contains("dark");
  if (isNight === wasNight) {
    return;
  }
  const heading = glideHeight(popover, oldBox.height);
  popover.append(canvas);
  list.style.opacity = "0";
  list.style.pointerEvents = "none";

  const base = defaultStyle("center");
  base.palette = paletteOf(isNight ? NIGHT_COLORS : DAY_COLORS);
  // By day the popover is white frost: Distortion Waves' look for a light
  // surface (fainter colour, a third of the blur, a near-black edge line and
  // particles, no milky core), as the kit's Sweep takes it since 3.4.9.
  const style = isNight ? base : lightStyle(base);
  const total = duration(style);
  const particles = makeParticles(style);
  const dots: DotBuffer = {
    count: 0,
    data: new Float32Array(particles.length * 3),
  };
  const front = newFront();
  const spot = { a: 0, x: 0, y: 0 };

  const layout = createSweepLayout({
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
  });
  const { layOut, placeOld, retakeNew, state } = layout;

  const showList = () => {
    list.style.opacity = "";
    list.style.pointerEvents = "";
  };
  let request = 0;
  const finish = () => {
    cancelAnimationFrame(request);
    renderer.clear();
    canvas.remove();
    showList();
    running = null;
  };
  running = { stop: finish };

  let frames = 0;
  /** Set once the front has crossed the whole popover. */
  let handedBack = false;
  const began = performance.now();
  const frame = (now: number) => {
    if (!popover.isConnected || renderer.lost) {
      finish();
      return;
    }
    const p = clamp(((now - began) * SPEED) / (total * 1000));
    if (p >= 1) {
      finish();
      return;
    }
    // The ghost's alpha is set before laying out, which places the old
    // picture again whenever the popover's box moves.
    const fading = clamp((now - began) / OLD_FADE_MS);
    const shown = 1 - (1 - OLD_GHOST) * (1 - (1 - fading) ** 2);
    const fades =
      Math.abs(shown - state.oldShown) > 0.05 ||
      (fading >= 1 && shown !== state.oldShown);
    if (fades) {
      state.oldShown = shown;
    }
    const fresh = state.laidOut;
    const { box, k, source } = layOut();
    frames += 1;
    if (!handedBack && fresh === state.laidOut && frames % RETAKE_EVERY === 0) {
      retakeNew(box, k);
    }
    if (fades && fresh === state.laidOut) {
      placeOld(box, k);
    }
    waveFront(p, source, box.width / k, box.height / k, style, null, front);
    // The front has left the popover: the live controls come back, as
    // Sweep gives the page back, and the wave keeps only its colour.
    if (front.hasCleared && !handedBack) {
      handedBack = true;
      showList();
    }
    dots.count = collectDots(particles, front, source, style, spot, dots);
    renderer.setBlur(style.blur);
    renderer.render(
      front,
      style,
      rimLumps(
        p * total,
        box.width / k,
        box.height / k,
        style.cornerRadius,
        style.rimPulse
      ),
      dots,
      renderLook(handedBack, isNight)
    );
    request = requestAnimationFrame(frame);
  };
  frame(began);
};
