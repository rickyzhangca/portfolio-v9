import { type LampShadow, lampShadowOpacity } from "@/lib/lamp-shadow";
import { getFrameTransformCache, subscribeLamp, wakeLamp } from "./desk-lamp";
import {
  isLampVisible,
  LAMP_SHADOW_MARGIN,
  screenBounds,
  screenLinear,
} from "./lamp-shadows";
import {
  claimLampShadow,
  getClaimedLampShadow,
  isClaimedPlaneOwned,
  markLampShadowReady,
} from "./lit-shadow";
import {
  ACTIVE_SCALE_DELTA,
  BLUR_DRIFT,
  type Drawn,
  drawOutline,
  NOCTURNE_DRIFT,
  OPACITY_STEP,
  RESOLUTION,
  SHADOW_STEP,
  takeOutlineTurn,
  ZOOM_DRIFT,
} from "./lit-sprite-draw";
import { readShape, type Shape, type SpriteOutline } from "./lit-sprite-shape";

export type { SpriteOutline } from "./lit-sprite-shape";

interface LampSpriteOptions {
  /** Inside the caster or behind it in the parent's isolated group. */
  canvas: HTMLCanvasElement;
  caster: HTMLElement;
  inside?: boolean;
  outline: SpriteOutline;
}

/**
 * Casts a caster's lamp shadow from a bitmap of its outline, blurred once,
 * in place of its drop-shadow filter (see `claimLampShadow`): each frame
 * only the bitmap's offset and opacity change, which the compositor applies
 * without blurring again. Every frame the lamp moves, the compositor redraws
 * the whole desk, and with it re-blurs every filter on screen, changed or
 * not: an open swag collection of 123 stickers spent a third of the GPU's
 * time on them. While the caster is lifted its blur grows past the
 * bitmap's, and the filter draws it. Returns the cleanup for an effect.
 */
export const runLampSprite = ({
  canvas,
  caster,
  inside = true,
  outline,
}: LampSpriteOptions) => {
  let cancelled = false;
  let drawn: Drawn | null = null;
  let written = "";
  let shape: Shape | null = null;
  let lastScreenScale: number | null = null;

  const hide = () => {
    if (written !== "hidden") {
      written = "hidden";
      canvas.style.opacity = "0";
    }
  };

  const place = (shadow: LampShadow, screenScale: number) => {
    if (!drawn) {
      return;
    }
    const x = Math.round((drawn.left + shadow.x) * screenScale * 4) / 4;
    const y = Math.round((drawn.top + shadow.y) * screenScale * 4) / 4;
    const opacity = lampShadowOpacity(shadow.opacity, shadow.nocturne ?? 0);
    const key = `${x} ${y} ${opacity}`;
    if (key === written) {
      return;
    }
    const [lastX, lastY, lastOpacity] = written.split(" ").map(Number);
    if (
      lastX !== undefined &&
      lastY !== undefined &&
      lastOpacity !== undefined &&
      Math.max(Math.abs(x - lastX), Math.abs(y - lastY)) < SHADOW_STEP &&
      Math.abs(opacity - lastOpacity) < OPACITY_STEP
    ) {
      return;
    }
    written = key;
    canvas.style.transform = `translate(${x / screenScale}px, ${y / screenScale}px)`;
    canvas.style.opacity = opacity.toFixed(3);
  };

  // A card's box or a cover's size can change; an image's cannot once it
  // has loaded, so stickers skip the reads.
  const tracksSize = outline !== "image";

  // The lamp hands over the shadow before the bitmap is ready, so its blur
  // can be matched; the filter keeps drawing until then.
  const release = claimLampShadow(caster, { inside, ready: false });
  const unsubscribe = subscribeLamp((_lamp, time) => {
    if (isClaimedPlaneOwned(caster)) {
      lastScreenScale = null;
      return hide;
    }
    const cache = getFrameTransformCache();
    const rect = screenBounds(caster, cache);
    const extent = Math.max(
      rect.width / (caster.offsetWidth || 1),
      rect.height / (caster.offsetHeight || 1)
    );
    if (!isLampVisible(rect, LAMP_SHADOW_MARGIN * 3 * extent)) {
      return hide;
    }
    const linear = screenLinear(caster, cache);
    const screenScale = Math.sqrt(
      Math.abs(linear.a * linear.d - linear.b * linear.c)
    );
    const isScaling =
      lastScreenScale !== null &&
      Math.abs(screenScale - lastScreenScale) > ACTIVE_SCALE_DELTA;
    lastScreenScale = screenScale;
    const zoomed =
      drawn !== null &&
      Math.abs(screenScale / drawn.screenScale - 1) > ZOOM_DRIFT;
    // Layout is read here, with every other listener's reads, and only when
    // a bitmap may be drawn: read after the frame's writes, each bitmap
    // forced a layout of its own.
    if (!drawn || zoomed || tracksSize) {
      shape = readShape(caster, outline);
    }
    const reshaped =
      drawn !== null &&
      shape !== null &&
      (Math.abs(shape.width - drawn.width) > 0.5 ||
        Math.abs(shape.height - drawn.height) > 0.5);
    // The lamp hands out this frame's shadow while its listener reads,
    // which may come after this one.
    return () => {
      if (cancelled) {
        return;
      }
      const shadow = getClaimedLampShadow(caster);
      if (!(shadow && screenScale)) {
        hide();
        return;
      }
      const nocturne = shadow.nocturne ?? 0;
      const nocturneDrifted =
        drawn !== null &&
        (Math.abs(nocturne - drawn.nocturne) > NOCTURNE_DRIFT ||
          ((nocturne === 0 || nocturne === 1) && nocturne !== drawn.nocturne));
      const drifted =
        zoomed ||
        reshaped ||
        nocturneDrifted ||
        (drawn !== null &&
          Math.abs(shadow.blur - drawn.blur) > drawn.blur * BLUR_DRIFT);
      if (drawn && isScaling && !reshaped) {
        if (drifted) {
          wakeLamp();
        }
        place(shadow, screenScale);
        return;
      }
      if (!drawn || drifted) {
        // Not loaded yet, or out of turns: the filter draws the shadow
        // meanwhile, or the old bitmap does.
        if (!shape) {
          return;
        }
        if (!takeOutlineTurn(time)) {
          wakeLamp();
          if (drawn) {
            place(shadow, screenScale);
          }
          return;
        }
        const first = !drawn;
        drawn = drawOutline(
          canvas,
          shape,
          shadow.blur,
          screenScale * RESOLUTION,
          nocturne
        );
        written = "";
        if (!drawn) {
          hide();
          return;
        }
        if (first) {
          markLampShadowReady(caster);
          // Shown from the next frame, when the lamp turns the filter off.
          hide();
          return;
        }
      }
      place(shadow, screenScale);
    };
  });

  return () => {
    cancelled = true;
    hide();
    release();
    unsubscribe();
  };
};
