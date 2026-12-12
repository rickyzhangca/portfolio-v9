/** What casts the shadow, in the caster's own px, and how to fill it. */
export interface Shape {
  fill: (context: CanvasRenderingContext2D) => void;
  height: number;
  left: number;
  top: number;
  width: number;
}

/**
 * The outline a sprite casts: the caster's image (a sticker, its alpha as
 * printed with `object-contain`), the rounded border box of its first other
 * child (a card), the rounded border boxes of all its other children joined
 * into one shape (a print and its label tab), or an SVG path over its whole
 * box (a folder cover's mask), given with the path's own size.
 */
export type SpriteOutline =
  | "box"
  | "boxes"
  | "image"
  | { radius: number }
  | { path: string; size: { height: number; width: number } };

/**
 * The caster's image once it has loaded. Read each time: the image loads
 * lazily, off screen, and the sticker's tooltip swaps it for a new element
 * once its module arrives.
 */
const loadedImage = (caster: HTMLElement) => {
  const image = caster.querySelector("img");
  return image?.complete && image.naturalWidth && image.offsetWidth
    ? image
    : null;
};

const imageShape = (caster: HTMLElement): Shape | null => {
  const image = loadedImage(caster);
  if (!image) {
    return null;
  }
  const box = { height: image.offsetHeight, width: image.offsetWidth };
  const ratio = image.naturalWidth / image.naturalHeight;
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  return {
    fill: (context) => context.drawImage(image, 0, 0, width, height),
    height,
    left: image.offsetLeft + (box.width - width) / 2,
    top: image.offsetTop + (box.height - height) / 2,
    width,
  };
};

const boxShape = (caster: HTMLElement): Shape | null => {
  const box = [...caster.children].find(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.tagName !== "CANVAS"
  );
  if (!box) {
    return null;
  }
  const { height, width } = {
    height: box.offsetHeight,
    width: box.offsetWidth,
  };
  const radius = Number.parseFloat(getComputedStyle(box).borderTopLeftRadius);
  return {
    fill: (context) => {
      context.beginPath();
      context.roundRect(0, 0, width, height, radius || 0);
      context.fill();
    },
    height,
    left: box.offsetLeft,
    top: box.offsetTop,
    width,
  };
};

const RADIUS_PROPERTIES = [
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
] as const;

/** Every child but the sprite's own canvas, joined into one silhouette. */
const boxesShape = (caster: HTMLElement): Shape | null => {
  const boxes = [...caster.children]
    .filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child.tagName !== "CANVAS" &&
        child.offsetWidth > 0 &&
        child.offsetHeight > 0
    )
    .map((child) => {
      const style = getComputedStyle(child);
      return {
        height: child.offsetHeight,
        left: child.offsetLeft,
        radii: RADIUS_PROPERTIES.map(
          (property) => Number.parseFloat(style[property]) || 0
        ),
        top: child.offsetTop,
        width: child.offsetWidth,
      };
    });
  if (boxes.length === 0) {
    return null;
  }
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const right = Math.max(...boxes.map((box) => box.left + box.width));
  const bottom = Math.max(...boxes.map((box) => box.top + box.height));
  return {
    fill: (context) => {
      context.beginPath();
      for (const box of boxes) {
        context.roundRect(
          box.left - left,
          box.top - top,
          box.width,
          box.height,
          box.radii
        );
      }
      context.fill("nonzero");
    },
    height: bottom - top,
    left,
    top,
    width: right - left,
  };
};

const pathShape = (
  caster: HTMLElement,
  { path, size }: { path: string; size: { height: number; width: number } }
): Shape => {
  const width = caster.offsetWidth;
  const height = caster.offsetHeight;
  return {
    fill: (context) => {
      context.scale(width / size.width, height / size.height);
      context.fill(new Path2D(path));
    },
    height,
    left: 0,
    top: 0,
    width,
  };
};

/** Reads the outline's place and size; layout, so in a lamp read phase. */
export const readShape = (caster: HTMLElement, outline: SpriteOutline) => {
  if (outline === "image") {
    return imageShape(caster);
  }
  if (outline === "box") {
    return boxShape(caster);
  }
  if (outline === "boxes") {
    return boxesShape(caster);
  }
  if ("path" in outline) {
    return pathShape(caster, outline);
  }
  const width = caster.offsetWidth;
  const height = caster.offsetHeight;
  return {
    fill: (context: CanvasRenderingContext2D) => {
      context.beginPath();
      context.roundRect(0, 0, width, height, outline.radius);
      context.fill();
    },
    height,
    left: 0,
    top: 0,
    width,
  };
};
