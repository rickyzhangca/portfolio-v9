import {
  type FoldPose,
  getFaceTint,
  getLightDirection,
  getPanelCreaseShading,
  getPanelPlacements,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  toCssMatrix,
  transformDirection,
  transformPoint,
  type Vec3,
} from "@/lib/map-fold";
import { buildFaceShadeBackground } from "./sheet-shading";

export interface PanelElements {
  back: HTMLCanvasElement | null;
  backShade: HTMLDivElement | null;
  front: HTMLCanvasElement | null;
  frontShade: HTMLDivElement | null;
  panel: HTMLDivElement | null;
}

export const renderSheetPose = (
  pose: FoldPose,
  focusScale: number,
  turn: number,
  tilt: number,
  panels: PanelElements[],
  light: Vec3 | null,
  lampOn: boolean
) => {
  const placements = getPanelPlacements(pose, focusScale, turn, tilt);
  const creaseShading = getPanelCreaseShading(pose);
  const tintPoints = [
    [0, PANEL_HEIGHT / 2, 0],
    [PANEL_WIDTH / 2, PANEL_HEIGHT / 2, 0],
    [PANEL_WIDTH, PANEL_HEIGHT / 2, 0],
  ] as const;
  for (const [i, { matrix }] of placements.entries()) {
    const elements = panels[i];
    if (!elements.panel) {
      continue;
    }
    elements.panel.style.transform = toCssMatrix(matrix);
    const normal = transformDirection(matrix, [0, 0, 1]);
    const frontUp = normal[2] >= 0;
    const visible: Vec3 = frontUp
      ? normal
      : [-normal[0], -normal[1], -normal[2]];
    const stops: ReturnType<typeof getFaceTint>[] = [];
    for (const point of tintPoints) {
      stops.push(
        getFaceTint(
          visible,
          getLightDirection(transformPoint(matrix, point), light),
          lampOn
        )
      );
    }
    if (!frontUp) {
      stops.reverse();
    }
    const shade = frontUp ? elements.frontShade : elements.backShade;
    if (shade) {
      const panelCrease = creaseShading[i];
      shade.style.backgroundImage = buildFaceShadeBackground(
        stops,
        frontUp ? panelCrease.front : panelCrease.back,
        frontUp,
        lampOn
      );
    }
  }
  return placements;
};
