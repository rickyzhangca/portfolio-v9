/** Width of the front cover sheet inside the 240 × 340 coordinate frame. */
export const FOLDER_FRONT_WIDTH = 235;

/** Outer die-cut corner radius on the front cover's right edge, in local CSS px. */
export const FOLDER_CORNER_RADIUS = 4.5;

/**
 * The folder outline: a crisp physical stationery front cover (`x = 0..235`,
 * `y = 0..340`) with tighter `2.5px` folded-spine left corners and crisp
 * `4.5px` die-cut right corners, leaving room on the right for the back cover,
 * index tab, and peeking inner sheets.
 */
export const FOLDER_SHAPE_PATH =
  "M2.5 0H230.5A4.5 4.5 0 0 1 235 4.5V335.5A4.5 4.5 0 0 1 230.5 340H2.5A2.5 2.5 0 0 1 0 337.5V2.5A2.5 2.5 0 0 1 2.5 0Z";

/** The outline's coordinate space; every folder cover is this size. */
export const FOLDER_SHAPE_SIZE = { height: 340, width: 240 } as const;

/** The outline as a CSS mask image, stretched to the cover with mask-size. */
export const FOLDER_MASK_IMAGE = `url("data:image/svg+xml,%3Csvg viewBox='0 0 ${FOLDER_SHAPE_SIZE.width} ${FOLDER_SHAPE_SIZE.height}' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='${FOLDER_SHAPE_PATH}'/%3E%3C/svg%3E")`;

/**
 * Transparent room the lit cover's canvas keeps past the outline on each
 * side, in local CSS px. The cover turns in 3D (`rotateY`) on hover, which
 * slants its top and bottom edges, and Chrome composites a 3D-transformed
 * layer without smoothing its edges: an outline flush with the canvas edge
 * showed stair steps. Inside this margin the shader's own coverage draws the
 * edge.
 */
export const FOLDER_CANVAS_MARGIN = 2;

/**
 * Where a cover's free edge lands on screen, in px from its spine, when it
 * turns `angleDeg` about the spine (CSS `rotateY`, negative lifts the free
 * edge toward the viewer) under `perspective(perspectivePx)` with the
 * transform origin on the spine. Lifting foreshortens the cover (`cos`) and
 * brings the edge nearer, which magnifies it a little.
 */
export const getCoverFreeEdgeX = (
  width: number,
  angleDeg: number,
  perspectivePx: number
) => {
  const angle = (angleDeg * Math.PI) / 180;
  const towardViewer = -width * Math.sin(angle);
  return (
    (width * Math.cos(angle) * perspectivePx) / (perspectivePx - towardViewer)
  );
};
