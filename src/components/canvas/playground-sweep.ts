import { flushSync } from "react-dom";
import { drawDom } from "@/components/liquid-glass/dom-snapshot";
import {
  defaultStyle,
  duration,
  lightStyle,
  makeParticles,
  newFront,
  type Palette,
  particleAt,
  type RGB,
  type Rect,
  rimLumps,
  waveFront,
} from "@/components/liquid-glass/glass-wave-model";
import {
  type DotBuffer,
  WaveRenderer,
} from "@/components/liquid-glass/glass-wave-renderer";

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

/** The popover's corner radius (`GlassPopoverContent`). */
const CORNER_PX = 26;
/** The screen the wave was tuned on, as Sweep scales it: 393 × 852 points. */
const PHONE = 393 * 852;
/** The most device pixels per CSS px a picture is taken at. */
const MOST_DPR = 2;
/** Frames between pictures of the new controls while the wave runs. */
const RETAKE_EVERY = 4;
/** The wave's colours by rig, read as Sweep reads four: deep, vivid, light, pale. */
const NIGHT_COLORS = ["#26237a", "#4a4fe0", "#8fa6ff", "#dfe8ff"] as const;
const DAY_COLORS = ["#dde2ea", "#ffffff", "#f2f4f8", "#ffffff"] as const;
/** The wave plays this much faster than Sweep's page-sized one. */
const SPEED = 2;
/**
 * The old controls fade to a ghost as the wave starts: they keep the old
 * rig's colours (a white tab pill, dark labels) on glass already turning,
 * and glared until the front swept them away. The ghost still bends.
 */
const OLD_GHOST = 0.22;
const OLD_FADE_MS = 200;
/** The popover's height glides between the rigs' panels with the wave. */
const HEIGHT_MS = 420;
const HEIGHT_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

const rgbOf = (hex: string): RGB => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

const blend = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Sweep's `paletteOf` for four colours of its own. */
const paletteOf = (colors: readonly string[]): Palette => {
  const [deep, vivid, light, pale] = [0, 1, 2, 3].map((index) =>
    rgbOf(colors[index % colors.length] ?? "#ffffff")
  ) as [RGB, RGB, RGB, RGB];
  return {
    ahead: pale,
    behind: deep,
    colors: [
      vivid,
      light,
      deep,
      pale,
      vivid,
      blend(light, pale, 0.5),
      blend(vivid, deep, 0.5),
    ],
  };
};

/** Ends the height glide under way, if any, leaving the popover at its own height. */
let settleHeight: (() => void) | null = null;

/**
 * Glides the popover from `from` px tall to the height its new controls
 * take. The popover is anchored at its foot (CSS anchor positioning), so it
 * grows and shrinks upward; the frost is `inset: 0` on it and follows.
 * Returns the height it is heading for.
 */
const glideHeight = (popover: HTMLElement, from: number) => {
  settleHeight?.();
  const to = popover.getBoundingClientRect().height;
  if (Math.abs(to - from) < 0.5) {
    return to;
  }
  popover.style.transition = "none";
  popover.style.height = `${from}px`;
  popover.getBoundingClientRect();
  popover.style.transition = `height ${HEIGHT_MS}ms ${HEIGHT_EASE}`;
  popover.style.height = `${to}px`;
  const done = () => {
    window.clearTimeout(timer);
    popover.style.height = "";
    popover.style.transition = "";
    settleHeight = null;
  };
  const timer = window.setTimeout(done, HEIGHT_MS + 50);
  settleHeight = done;
  return to;
};

/**
 * The wave on screen, if any. A change while it runs stops it where it is
 * and starts a new one from the controls as they stand: the rim and specks
 * linger for seconds after the controls are back, and a switch then must
 * still turn the popover.
 */
let running: { stop: () => void } | null = null;

/**
 * One canvas and WebGL2 context for every wave: a browser keeps only a few
 * contexts alive, and a context per switch would lose older ones.
 */
let shared: { canvas: HTMLCanvasElement; renderer: WaveRenderer } | null = null;
const waveRenderer = () => {
  if (!shared || shared.renderer.lost) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-glass-skip", "");
    canvas.className = "playground-wave";
    shared = { canvas, renderer: new WaveRenderer(canvas, { alpha: true }) };
  }
  return shared;
};

const supportsWave = () =>
  typeof window !== "undefined" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Inter with its tabular figures on, for the values in pictures: a canvas
 * cannot set `font-variant-numeric`, and Inter's tabular figures are their
 * own glyphs (the tabular 1 has a foot), so canvas text drew a different 1
 * that changed as the live controls came back. A face's `featureSettings`
 * does reach canvas text. It is the page's own Inter (Latin subset, the
 * same file the stylesheet links), loaded once the playground is wanted.
 */
const TABULAR_FAMILY = "Playground Tabular Figures";
const UPRIGHT = /font-style:\s*normal/u;
const FONT_URL = /url\(([^)]+)\)/u;
const FONT_WEIGHT = /font-weight:\s*([^;]+);/u;
let tabularFigures: Promise<void> | null = null;
let hasTabularFigures = false;

export const prepareTabularFigures = () => {
  if (tabularFigures || typeof FontFace === "undefined") {
    return;
  }
  const stylesheet = document.querySelector<HTMLLinkElement>(
    'link[rel="stylesheet"][href*="fonts.googleapis.com"]'
  );
  if (!stylesheet) {
    return;
  }
  tabularFigures = fetch(stylesheet.href)
    .then((response) => response.text())
    .then(async (css) => {
      const face = css
        .split("@font-face")
        .find(
          (block) =>
            block.includes("'Inter'") &&
            UPRIGHT.test(block) &&
            block.includes("U+0000-00FF")
        );
      const url = face && FONT_URL.exec(face)?.[1];
      if (!url) {
        return;
      }
      const weight = FONT_WEIGHT.exec(face)?.[1] ?? "400 700";
      const loaded = await new FontFace(TABULAR_FAMILY, `url(${url})`, {
        featureSettings: '"tnum" 1',
        weight,
      }).load();
      document.fonts.add(loaded);
      hasTabularFigures = true;
    })
    .catch(() => undefined);
};

/**
 * The values' rolling digits (NumberFlow) live in a shadow root, which
 * `drawDom` does not enter, and a canvas cannot set tabular figures: each
 * value has an invisible twin in plain text (`SNAPSHOT_TWIN`), laid out as
 * the digits are, and its characters are painted one by one where the twin
 * places them, so the picture's widths match the live value's.
 */
const paintRolledNumbers = (
  context: CanvasRenderingContext2D,
  list: HTMLElement,
  box: DOMRect
) => {
  const range = document.createRange();
  for (const element of list.querySelectorAll<HTMLElement>(
    "[data-snapshot-text]"
  )) {
    const text = element.firstChild;
    if (!(text instanceof Text)) {
      continue;
    }
    const style = getComputedStyle(element);
    const family = hasTabularFigures
      ? `"${TABULAR_FAMILY}", ${style.fontFamily}`
      : style.fontFamily;
    context.font = `${style.fontWeight} ${style.fontSize} ${family}`;
    // The visible colour is the twin's parent's: the twin is `invisible`.
    context.fillStyle = style.color;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    const ascent = context.measureText(text.data).fontBoundingBoxAscent;
    let offset = 0;
    for (const character of text.data) {
      range.setStart(text, offset);
      offset += character.length;
      range.setEnd(text, offset);
      const at = range.getBoundingClientRect();
      if (at.width > 0) {
        context.fillText(
          character,
          at.left - box.left,
          at.top - box.top + ascent
        );
      }
    }
  }
};

/**
 * The light dial's beam and strip turn with a CSS transform, which `drawDom`
 * does not apply (it paints the turned box upright): they are drawn here as
 * the dial draws them (`canvas-control-light-dial.tsx`).
 */
const paintLightDial = (
  context: CanvasRenderingContext2D,
  list: HTMLElement,
  box: DOMRect
) => {
  const dial = list.querySelector<HTMLElement>(
    '[aria-label="Light direction"]'
  );
  const beam = dial?.querySelector<HTMLElement>("[data-light-beam]");
  const strip = dial?.querySelector<HTMLElement>("[data-light-strip]");
  if (!(dial && beam && strip)) {
    return;
  }
  const angle = (Number(dial.getAttribute("aria-valuenow")) * Math.PI) / 180;
  const bounds = dial.getBoundingClientRect();
  const cx = bounds.left + bounds.width / 2 - box.left;
  const cy = bounds.top + bounds.height / 2 - box.top;
  const length = beam.offsetWidth;
  const current = getComputedStyle(dial).color;
  const pixelRatio = context.getTransform().a;
  context.save();
  context.translate(cx, cy);
  context.rotate(angle);
  const fade = context.createLinearGradient(0, 0, length, 0);
  fade.addColorStop(0, "transparent");
  fade.addColorStop(1, current);
  context.globalAlpha = 0.3;
  context.fillStyle = fade;
  context.fillRect(0, -0.5, length, 1);
  context.restore();

  const at = strip.getBoundingClientRect();
  context.save();
  context.translate(
    at.left + at.width / 2 - box.left,
    at.top + at.height / 2 - box.top
  );
  context.rotate(angle + Math.PI / 2);
  // `blur-sm`; a canvas filter counts device pixels, not the transform's.
  context.filter = `blur(${8 * pixelRatio}px)`;
  context.fillStyle = "rgb(188 216 255 / 0.5)";
  context.beginPath();
  context.roundRect(-20, -6, 40, 12, 6);
  context.fill();
  context.filter = "none";
  context.fillStyle = "rgb(0 0 0 / 0.3)";
  context.beginPath();
  context.roundRect(-17, -2.5, 34, 5, 2.5);
  context.fill();
  context.fillStyle = "#eef5ff";
  context.beginPath();
  context.roundRect(-16, -1.5, 32, 3, 1.5);
  context.fill();
  context.restore();
};

/** A picture of the popover's controls alone, in CSS px from `box`'s corner. */
const pictureOf = (
  list: HTMLElement,
  box: DOMRect,
  scale: number
): HTMLCanvasElement => {
  const picture = document.createElement("canvas");
  picture.width = Math.max(1, Math.round(box.width * scale));
  picture.height = Math.max(1, Math.round(box.height * scale));
  const context = picture.getContext("2d");
  if (context) {
    context.setTransform(scale, 0, 0, scale, 0, 0);
    drawDom(context, list, {
      origin: { left: box.left, top: box.top },
      region: {
        bottom: box.bottom,
        left: box.left,
        right: box.right,
        top: box.top,
      },
      skip: (element) =>
        element.hasAttribute("data-glass-skip") ||
        element.hasAttribute("data-light-beam") ||
        element.hasAttribute("data-light-strip"),
    });
    paintRolledNumbers(context, list, box);
    paintLightDial(context, list, box);
  }
  return picture;
};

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

  /** How much of the old controls shows, fading to `OLD_GHOST`. */
  let oldShown = 1;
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
      context.globalAlpha = oldShown;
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

  /** The popover's box when the pictures were last laid out, and its scale. */
  let laidOut: { box: DOMRect; k: number; source: Rect } | null = null;
  const layOut = () => {
    const box = popover.getBoundingClientRect();
    if (
      laidOut &&
      Math.abs(laidOut.box.top - box.top) < 0.5 &&
      Math.abs(laidOut.box.height - box.height) < 0.5 &&
      Math.abs(laidOut.box.width - box.width) < 0.5
    ) {
      return laidOut;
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
    laidOut = { box, k, source };
    return laidOut;
  };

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
      Math.abs(shown - oldShown) > 0.05 || (fading >= 1 && shown !== oldShown);
    if (fades) {
      oldShown = shown;
    }
    const fresh = laidOut;
    const { box, k, source } = layOut();
    frames += 1;
    if (!handedBack && fresh === laidOut && frames % RETAKE_EVERY === 0) {
      retakeNew(box, k);
    }
    if (fades && fresh === laidOut) {
      placeOld(box, k);
    }
    waveFront(p, source, box.width / k, box.height / k, style, null, front);
    // The front has left the popover: the live controls come back, as
    // Sweep gives the page back, and the wave keeps only its colour.
    if (front.hasCleared && !handedBack) {
      handedBack = true;
      showList();
    }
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
        p * total,
        box.width / k,
        box.height / k,
        style.cornerRadius,
        style.rimPulse
      ),
      dots,
      handedBack
        ? {
            floor: 0,
            gain: 1,
            light: !isNight,
            release: 1,
            round: true,
            same: false,
          }
        : {
            floor: 1,
            gain: 1,
            light: !isNight,
            release: 0,
            round: true,
            same: false,
          }
    );
    request = requestAnimationFrame(frame);
  };
  frame(began);
};
