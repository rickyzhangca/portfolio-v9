import {
  DEFAULT_LAMP_CONFIG,
  getNocturneHorizonAnchor,
  type LampConfig,
  NEUTRAL_NOCTURNE_KELVIN,
  NOCTURNE_STRIP_HALF_LENGTH_SCALE,
} from "@/lib/lamp-config";
import { getKelvinLightTint } from "@/lib/color-temperature";
import type { Linear2D } from "@/lib/lamp-shadow";

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Stationary linear horizon tube light in viewport CSS px ("screen px"). */
export interface ScreenHorizonStrip {
  angleRad: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  z: number;
}

/** Authoritative per-frame world/screen-space StudioRig state. */
export interface ScreenStudioRig {
  /** Stationary linear horizon tube light along the Nocturne horizon edge. */
  horizon: ScreenHorizonStrip;
  /** Handheld desk lamp position in screen px (`z = config.heightPx`). */
  lamp: Vec3;
  /** Smooth 0..1 mode blend (0 = Desk Lamp, 1 = Nocturne Backlit). */
  nocturne: number;
  /** Backlight / subsurface intensity multiplier (0..2). */
  nocturneGlow: number;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw (0 = final picture). */
  renderPass: number;
  /** Unit 3D studio softbox direction in screen space. */
  softboxDir: Vec3;
  /** Linear multiplier on the horizon strip's light for its colour temperature. */
  stripTint: Vec3;
}

/** World-consistent StudioRig transformed into a surface's local CSS px. */
export interface LocalStudioRig {
  /** Backlight / subsurface intensity multiplier (0..2). */
  glow: number;
  /** Smooth 0..1 mode blend (0 = Desk Lamp, 1 = Nocturne Backlit). */
  nocturne: number;
  /** Handheld point lamp in surface-local CSS px (always tracks pointer/resting lamp even during transition). */
  pointLamp: Vec3;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw (0 = final picture). */
  renderPass: number;
  /** Camera scale (`screenScale`) for scale-invariant physical bevels and distance falloff. */
  scale: number;
  /** Unit 3D studio softbox direction rotated into surface-local space. */
  softboxDir: Vec3;
  /** Horizon tube endpoint A in surface-local CSS px (z = height above z = 0). */
  stripA: Vec3;
  /** Horizon tube endpoint B in surface-local CSS px. */
  stripB: Vec3;
  /** Linear multiplier on the horizon strip's light for its colour temperature. */
  stripTint: Vec3;
}

/** Each packed `StudioRig` occupies 4 × `vec4f` (16 floats, 64 bytes). */
export const STUDIO_RIG_FLOATS = 16;

/** Raw upper-left 45° overhead architectural softbox direction before normalization. */
const RAW_SOFTBOX_X = -0.34;
const RAW_SOFTBOX_Y = -0.42;
const RAW_SOFTBOX_Z = 0.84;
const RAW_SOFTBOX_LEN = Math.hypot(RAW_SOFTBOX_X, RAW_SOFTBOX_Y, RAW_SOFTBOX_Z);

/** Normalized 3D overhead architectural softbox direction in screen space. */
export const STUDIO_SOFTBOX_DIR: Readonly<Vec3> = {
  x: RAW_SOFTBOX_X / RAW_SOFTBOX_LEN,
  y: RAW_SOFTBOX_Y / RAW_SOFTBOX_LEN,
  z: RAW_SOFTBOX_Z / RAW_SOFTBOX_LEN,
};

/** Unified Nocturne overhead ambient irradiance on a flat horizontal face (linear). */
export const NOCTURNE_AMBIENT_LINEAR = 0.032;
/** Cool nocturnal slate tint applied to the overhead ambient fill. */
export const NOCTURNE_AMBIENT_TINT = [0.78, 0.86, 1.0] as const;
/** Cool moonlit silver temperature at horizon strip endpoint A. */
export const NOCTURNE_STRIP_COOL = [0.88, 0.94, 1.0] as const;
/** Warm architectural tungsten-ivory temperature at horizon strip endpoint B. */
export const NOCTURNE_STRIP_WARM = [1.0, 0.9, 0.78] as const;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const normalize3 = (x: number, y: number, z: number): Vec3 => {
  const len = Math.hypot(x, y, z);
  if (len <= 1e-6) {
    return { ...STUDIO_SOFTBOX_DIR };
  }
  return { x: x / len, y: y / len, z: z / len };
};

export interface ComputeScreenStudioRigInput {
  config: Partial<LampConfig>;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw; 0 when omitted. */
  renderPass?: number;
  lamp: Vec2;
  nocturne: number;
  viewportHeight: number;
  viewportWidth: number;
}

/**
 * Computes the authoritative screen-space `ScreenStudioRig` for one frame:
 * the handheld lamp, the stationary linear horizon tube `[A, B]` along the
 * horizon tangent `(-sin(angle), cos(angle))`, and the unit studio softbox.
 */
export const computeScreenStudioRig = ({
  config,
  lamp,
  nocturne,
  renderPass = 0,
  viewportHeight,
  viewportWidth,
}: ComputeScreenStudioRigInput): ScreenStudioRig => {
  const vw = Math.max(viewportWidth, 1);
  const vh = Math.max(viewportHeight, 1);
  const angleDeg =
    config.nocturneAngleDeg ?? DEFAULT_LAMP_CONFIG.nocturneAngleDeg;
  const elevationPx =
    config.nocturneElevationPx ?? DEFAULT_LAMP_CONFIG.nocturneElevationPx;
  const heightPx = config.heightPx ?? DEFAULT_LAMP_CONFIG.heightPx;
  const nocturneGlow = Math.max(
    config.nocturneGlow ?? DEFAULT_LAMP_CONFIG.nocturneGlow,
    0
  );
  const [tintR, tintG, tintB] = getKelvinLightTint(
    config.nocturneKelvin ?? NEUTRAL_NOCTURNE_KELVIN,
    NEUTRAL_NOCTURNE_KELVIN
  );
  const angleRad = (angleDeg * Math.PI) / 180;
  const { x: cx, y: cy } = getNocturneHorizonAnchor(angleDeg, vw, vh);
  const halfLen = Math.max(vw, vh) * NOCTURNE_STRIP_HALF_LENGTH_SCALE;
  const tx = -Math.sin(angleRad);
  const ty = Math.cos(angleRad);

  return {
    horizon: {
      angleRad,
      ax: cx - tx * halfLen,
      ay: cy - ty * halfLen,
      bx: cx + tx * halfLen,
      by: cy + ty * halfLen,
      cx,
      cy,
      z: elevationPx,
    },
    lamp: {
      x: lamp.x,
      y: lamp.y,
      z: heightPx,
    },
    nocturne: clamp(nocturne, 0, 1),
    nocturneGlow,
    renderPass,
    softboxDir: { ...STUDIO_SOFTBOX_DIR },
    stripTint: { x: tintR, y: tintG, z: tintB },
  };
};

export interface ProjectStudioRigInput {
  height: number;
  linear: Linear2D;
  rectCenterX: number;
  rectCenterY: number;
  rig: ScreenStudioRig;
  width: number;
}

/**
 * Transforms a world/screen-space `ScreenStudioRig` through a surface's
 * inverse 2D affine transform (`screenLinear`) into surface-local CSS px so
 * rotated, scaled, and panned cards agree 100% on light direction and scale.
 */
export const projectStudioRigToLocal = ({
  height,
  linear,
  rectCenterX,
  rectCenterY,
  rig,
  width,
}: ProjectStudioRigInput): LocalStudioRig => {
  const det = linear.a * linear.d - linear.b * linear.c;
  const absDet = Math.abs(det);
  const safeDet = absDet < 1e-4 ? 1 : det;
  const scale = absDet < 1e-4 ? 1 : Math.sqrt(absDet);
  const invScale = 1 / scale;

  const projectPoint = (sx: number, sy: number, sz: number): Vec3 => {
    const dx = sx - rectCenterX;
    const dy = sy - rectCenterY;
    return {
      x: width / 2 + (linear.d * dx - linear.c * dy) / safeDet,
      y: height / 2 + (-linear.b * dx + linear.a * dy) / safeDet,
      z: sz * invScale,
    };
  };

  const sbX =
    (linear.d * rig.softboxDir.x - linear.c * rig.softboxDir.y) / safeDet;
  const sbY =
    (-linear.b * rig.softboxDir.x + linear.a * rig.softboxDir.y) / safeDet;
  const sbZ = rig.softboxDir.z * invScale;

  return {
    glow: rig.nocturneGlow,
    nocturne: rig.nocturne,
    pointLamp: projectPoint(rig.lamp.x, rig.lamp.y, rig.lamp.z),
    renderPass: rig.renderPass,
    scale,
    softboxDir: normalize3(sbX, sbY, sbZ),
    stripA: projectPoint(rig.horizon.ax, rig.horizon.ay, rig.horizon.z),
    stripB: projectPoint(rig.horizon.bx, rig.horizon.by, rig.horizon.z),
    stripTint: { ...rig.stripTint },
  };
};

/**
 * Packs a `LocalStudioRig` into 16 floats (`4 × vec4f`, 16-byte WGSL aligned):
 * - `[offset + 0..3]`:   `stripA`  `(ax, ay, az, nocturne)`
 * - `[offset + 4..7]`:   `stripB`  `(bx, by, bz, glow)`
 * - `[offset + 8..11]`:  `softbox` `(sx, sy, sz, scale)`
 * - `[offset + 12..15]`: `look`    `(stripTint.rgb, renderPass)`
 */
export const packStudioRig = (
  rig: LocalStudioRig,
  out: Float32Array,
  offset: number
): void => {
  out[offset] = rig.stripA.x;
  out[offset + 1] = rig.stripA.y;
  out[offset + 2] = rig.stripA.z;
  out[offset + 3] = rig.nocturne;
  out[offset + 4] = rig.stripB.x;
  out[offset + 5] = rig.stripB.y;
  out[offset + 6] = rig.stripB.z;
  out[offset + 7] = rig.glow;
  out[offset + 8] = rig.softboxDir.x;
  out[offset + 9] = rig.softboxDir.y;
  out[offset + 10] = rig.softboxDir.z;
  out[offset + 11] = rig.scale;
  out[offset + 12] = rig.stripTint.x;
  out[offset + 13] = rig.stripTint.y;
  out[offset + 14] = rig.stripTint.z;
  out[offset + 15] = rig.renderPass;
};
