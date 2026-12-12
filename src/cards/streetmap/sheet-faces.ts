import { FOLD_ROWS, PANEL_HEIGHT, PANEL_WIDTH } from "@/lib/map-fold";

export const createFaceSlicer = (resolution: number) => {
  const sizeFace = (canvas: HTMLCanvasElement, bleed: number) => {
    const edge = Math.ceil(bleed * resolution);
    canvas.width = PANEL_WIDTH * resolution + edge * 2;
    canvas.height = PANEL_HEIGHT * resolution + edge * 2;
    const inset = edge / resolution;
    const face = canvas.parentElement;
    if (face) {
      face.style.inset = `${-inset}px`;
    }
    canvas.style.width = `${PANEL_WIDTH + inset * 2}px`;
    canvas.style.height = `${PANEL_HEIGHT + inset * 2}px`;
    return edge;
  };
  /**
   * Bleed each face's edges, using the adjacent row's pixels at the open
   * sheet's cross crease. The back's cover keeps its own edge.
   */
  const slice = (
    canvas: HTMLCanvasElement,
    source: HTMLCanvasElement,
    column: number,
    row: number,
    edge: number,
    acrossRows = false
  ) => {
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }
    const sw = PANEL_WIDTH * resolution;
    const sh = PANEL_HEIGHT * resolution;
    const sx = column * sw;
    const sy = row * sh;
    const above = acrossRows && row > 0 ? edge : 0;
    const below = acrossRows && row < FOLD_ROWS - 1 ? edge : 0;
    const top = sy - above;
    const height = sh + above + below;
    context.drawImage(
      source,
      sx,
      top,
      sw,
      height,
      edge,
      edge - above,
      sw,
      height
    );
    if (edge <= 0) {
      return;
    }
    context.drawImage(
      source,
      sx,
      top,
      1,
      height,
      0,
      edge - above,
      edge,
      height
    );
    context.drawImage(
      source,
      sx + sw - 1,
      top,
      1,
      height,
      edge + sw,
      edge - above,
      edge,
      height
    );
    if (above === 0) {
      context.drawImage(
        canvas,
        0,
        edge,
        canvas.width,
        1,
        0,
        0,
        canvas.width,
        edge
      );
    }
    if (below === 0) {
      context.drawImage(
        canvas,
        0,
        edge + sh - 1,
        canvas.width,
        1,
        0,
        edge + sh,
        canvas.width,
        edge
      );
    }
  };
  return { sizeFace, slice };
};
