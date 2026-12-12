import {
  getLightDirection,
  PANEL_CORNERS,
  type PanelPlacement,
  transformPoint,
  type Vec3,
} from "@/lib/map-fold";

interface SheetShadow {
  context: CanvasRenderingContext2D | null;
  density: number;
  height: number;
  mask: HTMLCanvasElement;
  maskContext: CanvasRenderingContext2D | null;
  shadow: HTMLCanvasElement;
  width: number;
}

export const drawSheetShadow = (
  state: SheetShadow,
  placements: PanelPlacement[],
  light: Vec3 | null
) => {
  const {
    context,
    density: k,
    height: shadowHeight,
    mask,
    maskContext,
    shadow,
    width: shadowWidth,
  } = state;
  if (!(context && maskContext)) {
    return;
  }
  maskContext.setTransform(1, 0, 0, 1, 0, 0);
  maskContext.clearRect(0, 0, mask.width, mask.height);
  maskContext.setTransform(
    k,
    0,
    0,
    k,
    (shadowWidth / 2) * k,
    (shadowHeight / 2) * k
  );
  maskContext.fillStyle = "#000";
  let zSum = 0;
  let count = 0;
  for (const { matrix } of placements) {
    maskContext.beginPath();
    for (const [i, corner] of PANEL_CORNERS.entries()) {
      const point = transformPoint(matrix, corner);
      const direction = getLightDirection(point, light);
      const x = point[0] - (point[2] * direction[0]) / direction[2];
      const y = point[1] - (point[2] * direction[1]) / direction[2];
      if (i === 0) {
        maskContext.moveTo(x, y);
      } else {
        maskContext.lineTo(x, y);
      }
      zSum += point[2];
      count += 1;
    }
    maskContext.closePath();
    maskContext.fill();
  }
  const height = zSum / count;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, shadow.width, shadow.height);
  // Blurred through an offset shadow: WebKit ignores a context's filter.
  const far = shadow.width + 100;
  const pass = (alpha: number, blur: number) => {
    context.shadowColor = `rgba(20,14,8,${alpha})`;
    context.shadowBlur = blur * k * 2;
    context.shadowOffsetX = far;
    context.drawImage(mask, -far, 0);
  };
  const base = light ? 0.42 : 0.2;
  pass(base * (1 - Math.min(0.6, height / 400)), 3 + height * 0.22);
  if (height < 30) {
    pass(0.12 * (1 - height / 30), 1.5);
  }
};
