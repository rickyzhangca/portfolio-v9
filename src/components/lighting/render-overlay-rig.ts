import { getNocturneMix, getStudioRig, type LampPosition } from "./desk-lamp";
import { drawLabel, LABEL_HEIGHT } from "./render-overlay-label";

const LAMP = "rgb(245 158 11)";
const LAMP_FAINT = "rgb(245 158 11 / 0.45)";
const STRIP_COOL = "rgb(125 211 252)";
const STRIP_WARM = "rgb(253 186 116)";
const STATUS_LIVE = "rgb(16 185 129)";
const STATUS_IDLE = "rgb(163 163 163)";

export interface LoopStatus {
  isIdle: boolean;
  text: string;
}

/**
 * The rig as the shaders see it: the lamp's falloff (half and a fifth of
 * its light, `1 / (1 + (d / span)²)` with the day span of 1.9 × its
 * height), the softbox's direction, and at night the horizon strip from its
 * cool end to its warm one.
 */
export const drawRig = (
  context: CanvasRenderingContext2D,
  light: LampPosition,
  height: number
) => {
  const night = getNocturneMix();
  const rig = getStudioRig();
  const span = height * 1.9;
  context.lineWidth = 1;
  context.strokeStyle = LAMP_FAINT;
  context.setLineDash([4, 4]);
  for (const [radius, label] of [
    [span, "50%"],
    [span * 2, "20%"],
  ] as const) {
    context.globalAlpha = 1 - night;
    context.beginPath();
    context.arc(light.x, light.y, radius, 0, Math.PI * 2);
    context.stroke();
    if (night < 0.5) {
      drawLabel(
        context,
        label,
        light.x + radius * Math.SQRT1_2,
        light.y - radius * Math.SQRT1_2 - LABEL_HEIGHT,
        LAMP_FAINT
      );
    }
    context.globalAlpha = 1;
  }

  // The softbox is a direction, not a place: an arrow from the light toward
  // where it comes from.
  const { x: sx, y: sy } = rig.softboxDir;
  const length = Math.hypot(sx, sy);
  if (length > 0.01) {
    const reach = 70;
    const tipX = light.x + (sx / length) * reach;
    const tipY = light.y + (sy / length) * reach;
    context.setLineDash([]);
    context.strokeStyle = LAMP;
    context.beginPath();
    context.moveTo(light.x, light.y);
    context.lineTo(tipX, tipY);
    const angle = Math.atan2(sy, sx);
    for (const side of [-1, 1]) {
      context.moveTo(tipX, tipY);
      context.lineTo(
        tipX - 8 * Math.cos(angle + side * 0.45),
        tipY - 8 * Math.sin(angle + side * 0.45)
      );
    }
    context.stroke();
    drawLabel(context, "softbox", tipX + 4, tipY - 7, LAMP);
  }

  if (night > 0.01) {
    const { horizon } = rig;
    context.globalAlpha = night;
    const gradient = context.createLinearGradient(
      horizon.ax,
      horizon.ay,
      horizon.bx,
      horizon.by
    );
    gradient.addColorStop(0, STRIP_COOL);
    gradient.addColorStop(1, STRIP_WARM);
    context.strokeStyle = gradient;
    context.lineWidth = 4;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(horizon.ax, horizon.ay);
    context.lineTo(horizon.bx, horizon.by);
    context.stroke();
    context.globalAlpha = 1;
    drawLabel(
      context,
      `strip ${Math.round(horizon.z)}px · ${Math.round((horizon.angleRad * 180) / Math.PI)}°`,
      horizon.cx + 8,
      horizon.cy + 8,
      LAMP
    );
  }
};

/** The light's crosshair, its height, and under it the lamp loop's state. */
export const drawLight = (
  context: CanvasRenderingContext2D,
  light: LampPosition,
  height: number,
  status: LoopStatus
) => {
  context.strokeStyle = LAMP;
  context.lineWidth = 1.5;
  context.setLineDash([]);
  context.beginPath();
  context.arc(light.x, light.y, 9, 0, Math.PI * 2);
  context.moveTo(light.x - 15, light.y);
  context.lineTo(light.x + 15, light.y);
  context.moveTo(light.x, light.y - 15);
  context.lineTo(light.x, light.y + 15);
  context.stroke();
  const kind = getNocturneMix() > 0.5 ? "strip" : "lamp";
  drawLabel(
    context,
    `${kind} h ${Math.round(height)}px`,
    light.x + 14,
    light.y + 8,
    LAMP
  );
  drawLabel(
    context,
    status.text,
    light.x + 14,
    light.y + 24,
    status.isIdle ? STATUS_IDLE : STATUS_LIVE
  );
};
