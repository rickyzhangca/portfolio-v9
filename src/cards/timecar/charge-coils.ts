import { DEPARTURE, getReach, type Point } from "@/lib/flux-charge";
import { COIL_GLOW, MARGIN } from "./charge-config";

interface CoilSprites {
  bloom: HTMLCanvasElement;
  halo: HTMLCanvasElement;
  scale: number;
  sharp: HTMLCanvasElement;
}

export const createCoilRenderer = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number
) => {
  let sprites: CoilSprites | undefined;
  const pulseCanvas = document.createElement("canvas");
  const pulseContext = pulseCanvas.getContext("2d");

  const getSprites = (coils: Point[], pixelRatio: number) => {
    const scale = pixelRatio * 1.5;
    if (sprites?.scale === scale || coils.length === 0) {
      return sprites;
    }
    const sharp = document.createElement("canvas");
    const halo = document.createElement("canvas");
    const bloom = document.createElement("canvas");
    sharp.width = Math.round(width * scale);
    sharp.height = Math.round(height * scale);
    for (const sprite of [halo, bloom]) {
      sprite.width = sharp.width;
      sprite.height = sharp.height;
    }
    const sharpContext = sharp.getContext("2d");
    const haloContext = halo.getContext("2d");
    const bloomContext = bloom.getContext("2d");
    if (!(sharpContext && haloContext && bloomContext)) {
      return;
    }
    sharpContext.setTransform(scale, 0, 0, scale, 0, 0);
    sharpContext.fillStyle = "rgb(252, 254, 255)";
    for (const coil of coils) {
      sharpContext.beginPath();
      sharpContext.arc(coil.x, coil.y, 0.52, 0, Math.PI * 2);
      sharpContext.fill();
    }
    haloContext.shadowColor = "rgb(55, 195, 255)";
    haloContext.shadowBlur = COIL_GLOW.blur * 2 * scale;
    haloContext.shadowOffsetX = sharp.width;
    for (let pass = 0; pass < 2; pass += 1) {
      haloContext.drawImage(sharp, -sharp.width, 0);
    }
    bloomContext.shadowColor = "rgb(30, 135, 255)";
    bloomContext.shadowBlur = COIL_GLOW.bloom * 2 * scale;
    bloomContext.shadowOffsetX = sharp.width;
    for (let pass = 0; pass < 2; pass += 1) {
      bloomContext.drawImage(halo, -sharp.width, 0);
    }
    pulseCanvas.width = sharp.width;
    pulseCanvas.height = sharp.height;
    sprites = { bloom, halo, scale, sharp };
    return sprites;
  };

  return (
    coils: Point[],
    pixelRatio: number,
    level: number,
    departing: boolean,
    departedAt: number,
    noseAt: number,
    now: number
  ) => {
    const current = getSprites(coils, pixelRatio);
    if (level <= 0 || !current || !pulseContext) {
      return;
    }
    const drive = departing
      ? Math.min(
          1,
          Math.max(
            0,
            (now - departedAt - DEPARTURE.driveFromMs) /
              (noseAt - DEPARTURE.driveFromMs)
          )
        )
      : 0;
    const reach = departing ? width : getReach(level) * width;
    context.save();
    context.beginPath();
    context.rect(-MARGIN, -MARGIN, reach + MARGIN, height + MARGIN * 2);
    context.clip();
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = Math.min(1, level) * (0.55 + 0.35 * drive);
    context.drawImage(current.bloom, 0, 0, width, height);
    context.globalAlpha = Math.min(1, level) * (0.85 + 0.15 * drive);
    context.drawImage(current.halo, 0, 0, width, height);
    const speed = departing ? -(0.28 + 0.75 * drive) : 0.14;
    const gap = COIL_GLOW.pulseGap * (departing ? 1 - 0.4 * drive : 1);
    const phase = (((now * speed) % gap) + gap) % gap;
    pulseContext.setTransform(current.scale, 0, 0, current.scale, 0, 0);
    pulseContext.globalCompositeOperation = "source-over";
    pulseContext.clearRect(0, 0, width, height);
    for (let x = phase - gap; x < width + gap; x += gap) {
      const band = pulseContext.createLinearGradient(x - 14, 0, x + 14, 0);
      band.addColorStop(0, "rgba(255, 255, 255, 0)");
      band.addColorStop(0.5, "rgba(255, 255, 255, 1)");
      band.addColorStop(1, "rgba(255, 255, 255, 0)");
      pulseContext.fillStyle = band;
      pulseContext.fillRect(x - 14, 0, 28, height);
    }
    pulseContext.globalCompositeOperation = "destination-in";
    pulseContext.drawImage(current.halo, 0, 0, width, height);
    context.globalAlpha = Math.min(1, level);
    context.drawImage(pulseCanvas, 0, 0, width, height);
    context.globalAlpha = Math.min(1, level) * (0.88 + 0.12 * drive);
    context.drawImage(current.sharp, 0, 0, width, height);
    context.restore();
  };
};
