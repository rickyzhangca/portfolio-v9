/** The linear part (rotation, scale, skew) of a 2D CSS transform. */
export interface Linear2D {
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface LampShadowInput {
  /** Caster center on screen, in px. */
  center: { x: number; y: number };
  lamp: { x: number; y: number };
  /** Lamp height above the desk, in screen px. */
  lampHeight: number;
  /** Caster height above the desk, in screen px. */
  lift: number;
  /** Maps the caster's own CSS px to screen px. */
  linear: Linear2D;
  /**
   * Smooth 0..1 blend into Nocturne backlit mode. Low grazing light stretches
   * shadow reach, softens the penumbra, and deepens the shadow tint for dark
   * obsidian backgrounds. Defaults to 0 (Desk Lamp mode).
   */
  nocturne?: number;
  /**
   * The caster's height while it lies still, in screen px; lifting it above
   * that (hovered, carried) loosens its contact shadow. Defaults to `lift`.
   */
  rest?: number;
}

/** A drop shadow in the caster's own CSS px, ready for `drop-shadow()`. */
export interface LampShadow {
  blur: number;
  /**
   * The soft dark right under the caster, where it hides the desk from the
   * room's light: tight and dark while it rests, fading and spreading as it
   * is lifted, as under the lit keycaps (keycaps-shader.wgsl).
   */
  contact: { blur: number; opacity: number };
  /** 0..1 Nocturne blend for shadow colour darkening (omitted or 0 in Lamp mode). */
  nocturne?: number;
  opacity: number;
  x: number;
  y: number;
}

/**
 * Shadows lean cool: where the warm lamp is blocked, only the room's light
 * is left. A tint darkens less than black, so its opacity is raised to keep
 * shadows as deep. The shaders use the same (`SHADOW_TINT`, `SHADOW_DEPTH`).
 */
const LAMP_SHADOW_RGB = [28, 36, 59] as const;
const NOCTURNE_SHADOW_RGB = [2, 4, 8] as const;
const SHADOW_DEPTH = 1.16;
const NOCTURNE_SHADOW_DEPTH = 1.55;
/** Minimum Nocturne shadow falloff span in screen px so grazing elevation stays strong across the desk. */
const NOCTURNE_MIN_FALLOFF_SPAN = 1100;

/**
 * Shadow colour without alpha, blended between cool slate (Desk Lamp) and
 * near-black obsidian (Nocturne). Shared by CSS filters and LampSprite bitmaps.
 */
export const lampShadowRgb = (nocturne = 0): string => {
  const mix = Math.min(Math.max(nocturne, 0), 1);
  const r = Math.round(
    LAMP_SHADOW_RGB[0] + (NOCTURNE_SHADOW_RGB[0] - LAMP_SHADOW_RGB[0]) * mix
  );
  const g = Math.round(
    LAMP_SHADOW_RGB[1] + (NOCTURNE_SHADOW_RGB[1] - LAMP_SHADOW_RGB[1]) * mix
  );
  const b = Math.round(
    LAMP_SHADOW_RGB[2] + (NOCTURNE_SHADOW_RGB[2] - LAMP_SHADOW_RGB[2]) * mix
  );
  return `rgb(${r} ${g} ${b})`;
};

/**
 * Depth-adjusted shadow opacity matching `DeskShadowPlane` and `lampShadowFilter`,
 * shared by `LampSprite` so irregular stickers match bare-desk shadows seamlessly.
 */
export const lampShadowOpacity = (opacity: number, nocturne = 0): number => {
  const mix = Math.min(Math.max(nocturne, 0), 1);
  const depth = SHADOW_DEPTH + (NOCTURNE_SHADOW_DEPTH - SHADOW_DEPTH) * mix;
  const maxAlpha = mix > 0 ? 0.92 : 1;
  return Math.min(Math.max(opacity, 0) * depth, maxAlpha);
};

const shadowColor = (opacity: number, nocturne = 0) => {
  const rgb = lampShadowRgb(nocturne);
  const alpha = lampShadowOpacity(opacity, nocturne);
  return `${rgb.slice(0, -1)} / ${alpha.toFixed(3)})`;
};

/**
 * The contact shadow at rest: its darkness and blur (screen px), then how
 * fast it fades and spreads per screen px the caster is lifted.
 */
const CONTACT_OPACITY = 0.2;
const CONTACT_BLUR = 3;
const CONTACT_FADE = 0.15;
const CONTACT_SPREAD = 0.6;

/**
 * Projects a caster's shadow away from a point lamp, matching the lit
 * MacBook's shader: higher casters and casters further from the lamp throw
 * longer, softer shadows, capped at 1.6x their height in Desk Lamp mode and
 * relaxing smoothly up to 3.8x under Nocturne's low horizon strip. The result
 * is in the caster's own space, because drop-shadow offsets rotate and scale
 * with the element. Returns null when the caster is collapsed to nothing.
 */
export const projectLampShadow = ({
  center,
  lamp,
  lampHeight,
  lift,
  linear,
  nocturne = 0,
  rest = lift,
}: LampShadowInput): LampShadow | null => {
  const det = linear.a * linear.d - linear.b * linear.c;
  if (Math.abs(det) < 1e-4) {
    return null;
  }

  const nocturneMix = Math.min(Math.max(nocturne, 0), 1);
  const awayX = center.x - lamp.x;
  const awayY = center.y - lamp.y;
  const distance = Math.hypot(awayX, awayY);
  const reach = lift / Math.max(lampHeight - lift, 1);
  const maxReachRatio = 1.6 + nocturneMix * 2.2;
  const length = Math.min(distance * reach, lift * maxReachRatio);
  const unit = distance > 0 ? length / distance : 0;
  const screenX = awayX * unit;
  const screenY = awayY * unit;
  const blur =
    1.5 +
    lift * (0.45 + nocturneMix * 0.16) +
    length * (0.15 + nocturneMix * 0.06);
  // Further from the lamp, less direct light: a fainter shadow. Nocturne's
  // horizon strip sits far out at the viewport edge at low grazing elevation,
  // so its falloff span stays wide enough to match DeskShadowPlane across the desk.
  const lampSpan = lampHeight * 1.9;
  const nocturneSpan = Math.max(lampHeight * 6.4, NOCTURNE_MIN_FALLOFF_SPAN);
  const falloffSpan = lampSpan + (nocturneSpan - lampSpan) * nocturneMix;
  const falloff = 1 / (1 + (distance / Math.max(falloffSpan, 1)) ** 2);
  const scale = Math.sqrt(Math.abs(det));
  const raised = Math.max(lift - rest, 0);
  const shadow: LampShadow = {
    blur: blur / scale,
    contact: {
      blur: (CONTACT_BLUR + raised * CONTACT_SPREAD) / scale,
      opacity:
        (CONTACT_OPACITY * (1 + nocturneMix * 1.8)) /
        (1 + raised * CONTACT_FADE),
    },
    opacity: (0.08 + 0.16 * falloff) * (1 + nocturneMix * 1.35),
    x: (linear.d * screenX - linear.c * screenY) / det,
    y: (-linear.b * screenX + linear.a * screenY) / det,
  };
  if (nocturneMix > 0) {
    shadow.nocturne = nocturneMix;
  }
  return shadow;
};

/** The CSS filter for a lamp shadow. */
export const lampShadowFilter = ({
  blur,
  nocturne,
  opacity,
  x,
  y,
}: LampShadow) =>
  `drop-shadow(${x.toFixed(1)}px ${y.toFixed(1)}px ${blur.toFixed(1)}px ${shadowColor(opacity, nocturne)})`;

/**
 * The same lamp shadow as a box-shadow, for casters whose outline is their
 * rounded border box. Chrome and Safari read drop-shadow's blur as the
 * Gaussian's standard deviation and box-shadow's as twice that, so the blur
 * doubles; on an opaque box the two then draw alike.
 */
export const lampBoxShadow = ({ blur, nocturne, opacity, x, y }: LampShadow) =>
  `${x.toFixed(1)}px ${y.toFixed(1)}px ${(blur * 2).toFixed(1)}px ${shadowColor(opacity, nocturne)}`;

/**
 * The CSS box-shadow for a contact shadow, for casters whose outline is
 * their rounded border box. The lamp's filter then takes in its faint halo,
 * as it would cast the paper's own edge.
 */
export const contactBoxShadow = ({ contact, nocturne }: LampShadow) =>
  `0 0 ${contact.blur.toFixed(1)}px ${shadowColor(contact.opacity, nocturne)}`;
