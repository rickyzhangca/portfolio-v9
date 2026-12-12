import alloFontUrl from "@/assets/fonts/allo/allo-latin-variable.woff2?url";
import { drawDom } from "@/components/liquid-glass/dom-snapshot";

/**
 * Allo with its tabular figures on, for the values in pictures: a canvas
 * cannot set `font-variant-numeric`, so canvas text drew proportional digits
 * that changed width as the live controls came back. A face's
 * `featureSettings` does reach canvas text. It is the page's own Allo (the
 * same file `index.css` names), loaded once the playground is wanted.
 */
const TABULAR_FAMILY = "Playground Tabular Figures";
let tabularFigures: Promise<void> | null = null;
let hasTabularFigures = false;

export const prepareTabularFigures = () => {
  if (tabularFigures || typeof FontFace === "undefined") {
    return;
  }
  tabularFigures = new FontFace(TABULAR_FAMILY, `url(${alloFontUrl})`, {
    featureSettings: '"tnum" 1',
    weight: "400 700",
  })
    .load()
    .then((loaded) => {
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
export const pictureOf = (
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
