import { getBumperLevel, type Point } from "@/lib/flux-charge";
import { BUMPER } from "./charge-config";

export const createBumperEdge = (width: number, height: number) => {
  let bumper: Point[] | undefined;
  return (alpha: Uint8Array | undefined) => {
    if (bumper || !alpha) {
      return bumper;
    }
    const edge: Point[] = [];
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width * 0.06; x += 1) {
        if ((alpha[y * width + x] ?? 0) >= 128) {
          edge.push({ x: x + 1.2, y });
          break;
        }
      }
    }
    const front = Math.min(...edge.map((point) => point.x));
    bumper = edge.filter((point) => point.x <= front + 2.5);
    return bumper;
  };
};

export const getBumperGlow = (
  now: number,
  level: number,
  driving: boolean,
  departedAt: number,
  noseAt: number
) => {
  const base = getBumperLevel(level, driving);
  if (base <= 0) {
    return 0;
  }
  if (driving) {
    const run = (now - departedAt) / noseAt;
    return Math.min(1, 0.6 + (run / 0.35) * 0.4) * (0.9 + Math.random() * 0.2);
  }
  return base * (0.78 + 0.12 * Math.sin(now / 41) + Math.random() * 0.1);
};

export const drawBumper = (
  context: CanvasRenderingContext2D,
  edge: Point[] | undefined,
  burn: number
) => {
  if (!edge || edge.length < 2 || burn <= 0.01) {
    return;
  }
  const [first] = edge;
  const lastPt = edge.at(-1);
  context.save();
  context.globalCompositeOperation = "lighter";
  if (first && lastPt) {
    const midX = (first.x + lastPt.x) / 2;
    const midY = (first.y + lastPt.y) / 2;
    const spanY = Math.max(18, Math.abs(lastPt.y - first.y) * 0.65);
    context.save();
    context.translate(midX, midY);
    context.scale(0.55, 1);
    const halo = context.createRadialGradient(0, 0, 0, 0, 0, spanY);
    halo.addColorStop(0, `rgba(110, 205, 255, ${0.42 * burn})`);
    halo.addColorStop(0.35, `rgba(50, 150, 255, ${0.22 * burn})`);
    halo.addColorStop(0.7, `rgba(35, 120, 255, ${0.07 * burn})`);
    halo.addColorStop(1, "rgba(35, 120, 255, 0)");
    context.fillStyle = halo;
    context.beginPath();
    context.arc(0, 0, spanY, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  for (const [index, point] of edge.entries()) {
    if (index === 0) {
      context.moveTo(point.x, point.y);
    } else {
      context.lineTo(point.x, point.y);
    }
  }
  for (const layer of BUMPER.layers) {
    context.lineWidth = layer.width * (0.8 + 0.2 * burn);
    context.strokeStyle = `rgba(${layer.rgb}, ${Math.min(1, layer.opacity * burn)})`;
    context.stroke();
  }
  context.restore();
};
