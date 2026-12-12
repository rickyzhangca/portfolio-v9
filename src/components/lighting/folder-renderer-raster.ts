import type { BoardGlow } from "@/cards/registry";
import { FOLDER_SHAPE_PATH, FOLDER_SHAPE_SIZE } from "@/lib/folder-shape";
import {
  BEVEL_BLUR,
  BULGE_BLUR,
  GLOW_DENSITY,
  SEAM,
  SEAM_DENSITY,
  SHAPE_DENSITY,
  SHAPE_MARGIN,
} from "./folder-renderer-constants";
import { drawRoundedRect } from "./folder-renderer-draw";

// Safari keeps a 2D context's `filter` and reads it back, but draws through
// it unblurred, so a probe checks that a blur actually spreads.
export let filterBlurs: boolean | undefined;
export const canFilterBlur = () => {
  if (filterBlurs === undefined) {
    const context = new OffscreenCanvas(16, 16).getContext("2d");
    if (context) {
      context.filter = "blur(2px)";
      context.fillRect(8, 0, 8, 16);
      filterBlurs = (context.getImageData(5, 8, 1, 1).data[3] ?? 0) > 0;
    } else {
      filterBlurs = false;
    }
  }
  return filterBlurs;
};

export const drawBlurred = (
  context: OffscreenCanvasRenderingContext2D,
  sigma: number,
  color: string,
  draw: () => void
) => {
  context.save();
  if (sigma > 0 && canFilterBlur()) {
    context.filter = `blur(${sigma}px)`;
  } else if (sigma > 0) {
    const away = context.canvas.width + sigma * 8;
    context.setTransform(
      new DOMMatrix()
        .translateSelf(-away, 0)
        .multiplySelf(context.getTransform())
    );
    context.shadowColor = color;
    context.shadowBlur = sigma * 2;
    context.shadowOffsetX = away;
  }
  draw();
  context.restore();
};

export const rasterizeOutline = (size: { height: number; width: number }) => {
  const canvas = new OffscreenCanvas(
    Math.ceil((size.width + SHAPE_MARGIN * 2) * SHAPE_DENSITY),
    Math.ceil((size.height + SHAPE_MARGIN * 2) * SHAPE_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder outline");
  }
  context.scale(SHAPE_DENSITY, SHAPE_DENSITY);
  context.translate(SHAPE_MARGIN, SHAPE_MARGIN);
  context.scale(
    size.width / FOLDER_SHAPE_SIZE.width,
    size.height / FOLDER_SHAPE_SIZE.height
  );
  const outline = new Path2D(FOLDER_SHAPE_PATH);
  context.globalCompositeOperation = "lighter";
  for (const [color, blur] of [
    ["#f00", 0],
    ["#0f0", BEVEL_BLUR],
    ["#00f", BULGE_BLUR],
  ] as const) {
    context.fillStyle = color;
    drawBlurred(context, blur * SHAPE_DENSITY, color, () =>
      context.fill(outline)
    );
  }
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

export const rasterizeGlows = (
  size: { height: number; width: number },
  glows: readonly BoardGlow[]
) => {
  const canvas = new OffscreenCanvas(
    Math.ceil(size.width * GLOW_DENSITY),
    Math.ceil(size.height * GLOW_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder glows");
  }
  for (const { at, color, size: radius } of [...glows].reverse()) {
    context.setTransform(
      radius.x * canvas.width,
      0,
      0,
      radius.y * canvas.height,
      at.x * canvas.width,
      at.y * canvas.height
    );
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, `${color}00`);
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
  }
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};

export const rasterizeSeam = (size: { height: number; width: number }) => {
  const canvas = new OffscreenCanvas(
    Math.ceil((size.width + SHAPE_MARGIN * 2) * SEAM_DENSITY),
    Math.ceil((size.height + SHAPE_MARGIN * 2) * SEAM_DENSITY)
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D context for the folder seam");
  }
  context.scale(SEAM_DENSITY, SEAM_DENSITY);
  context.translate(SHAPE_MARGIN, SHAPE_MARGIN);
  context.scale(
    size.width / FOLDER_SHAPE_SIZE.width,
    size.height / FOLDER_SHAPE_SIZE.height
  );
  const unit = FOLDER_SHAPE_SIZE.width / size.width;
  const outline = new Path2D(FOLDER_SHAPE_PATH);
  context.clip(outline);
  const band = (color: string, width: number, dash: number[], blur: number) => {
    const layer = new OffscreenCanvas(canvas.width, canvas.height);
    const layerContext = layer.getContext("2d");
    if (!layerContext) {
      throw new Error("No 2D context for the folder seam");
    }
    layerContext.setTransform(context.getTransform());
    layerContext.setLineDash(dash.map((length) => length * unit));
    layerContext.lineCap = "round";
    layerContext.lineJoin = "round";
    layerContext.strokeStyle = color;
    layerContext.lineWidth = width * unit;
    drawRoundedRect(
      layerContext,
      SEAM.x,
      SEAM.y,
      SEAM.width,
      SEAM.height,
      SEAM.radius
    );
    layerContext.stroke();
    context.save();
    context.resetTransform();
    context.globalCompositeOperation = "lighter";
    drawBlurred(context, blur * SEAM_DENSITY, color, () =>
      context.drawImage(layer, 0, 0)
    );
    context.restore();
  };
  band("#0f0", SEAM.groove, [], 0.7);
  band("#f00", SEAM.thread, [SEAM.dash, SEAM.gap], 0.3);
  return createImageBitmap(canvas, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "premultiply",
  });
};
