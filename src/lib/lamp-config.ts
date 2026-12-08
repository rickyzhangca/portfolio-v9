/** Active studio lighting mode for the canvas desk. */
export type LightingMode = "off" | "lamp" | "nocturne";

/** Desk lamp and Nocturne studio rig settings the playground can tune. */
export interface LampConfig {
  /** Lamp height above the desk, in screen px. Shared by every shadow. */
  heightPx: number;
  /**
   * Colour temperature of the lamp's pool, in kelvin. `NEUTRAL_LAMP_KELVIN`
   * is the designed halogen tone; lower warms the room, higher cools it.
   */
  kelvin: number;
  /**
   * Nocturne horizon strip azimuth in degrees (0..360, screen coordinates:
   * 0° = right (+x), 90° = bottom (+y), 180° = left (-x), 270° = top (-y)).
   * Default 122° sits along the bottom-left horizon, raking up-and-right
   * across the obsidian desk.
   */
  nocturneAngleDeg: number;
  /** Nocturne grazing horizon light elevation in screen px (36..180). */
  nocturneElevationPx: number;
  /** Nocturne subsurface backlight & coloured desk caustic intensity (0..2). */
  nocturneGlow: number;
  /**
   * Colour temperature of the Nocturne horizon strip, in kelvin.
   * `NEUTRAL_NOCTURNE_KELVIN` is the designed cool-to-tungsten strip; lower
   * warms it, higher turns it moonlit blue.
   */
  nocturneKelvin: number;
  /** Radius of the lamp's pool of light on the room, in screen px. */
  poolRadiusPx: number;
  /** How dark the room gets outside the pool; 1 is the designed dimming. */
  roomDim: number;
}

/**
 * How quickly the lamp catches up with the pointer, per second: a time
 * constant of 25ms. At 16 the light trailed a 900px/s sweep by 54ms (about
 * 48px) and took 200ms to cover 95% of a jump, which read as the lighting
 * not following the hand; at 40 it trails by 18ms, about a frame, with no
 * more late frames and the lit surfaces no staler. At 70 it trailed by 8ms
 * but the surfaces' lighting ran two frames older.
 */
export const LAMP_FOLLOW_RATE = 40;

/**
 * Distance of the stationary Nocturne horizon strip anchor from the viewport
 * center, as a share of `max(viewportWidth, viewportHeight)`.
 */
export const NOCTURNE_HORIZON_RADIUS_SCALE = 0.72;

/**
 * Half-length of the stationary Nocturne linear horizon tube light along the
 * horizon tangent, as a share of `max(viewportWidth, viewportHeight)`.
 */
export const NOCTURNE_STRIP_HALF_LENGTH_SCALE = 0.48;

/** The room's designed tone; the kelvin setting tints relative to it. */
export const NEUTRAL_LAMP_KELVIN = 4500;
/** The horizon strip's designed tone; its kelvin setting tints relative to it. */
export const NEUTRAL_NOCTURNE_KELVIN = 6500;

export const DEFAULT_LAMP_CONFIG: LampConfig = {
  heightPx: 240,
  kelvin: NEUTRAL_LAMP_KELVIN,
  nocturneAngleDeg: 125,
  nocturneElevationPx: 66,
  nocturneGlow: 1.15,
  nocturneKelvin: NEUTRAL_NOCTURNE_KELVIN,
  poolRadiusPx: 900,
  roomDim: 1,
};

/**
 * Computes the stationary Nocturne horizon strip anchor in client px for a
 * viewport of size `(viewportWidth, viewportHeight)`.
 *
 * `angleDeg` uses screen azimuth (`+x` right, `+y` down):
 * - 0°: right edge
 * - 90°: bottom edge
 * - 122°: bottom-left horizon (shining up-and-right across the desk)
 * - 180°: left edge
 * - 270°: top edge
 */
export const getNocturneHorizonAnchor = (
  angleDeg: number,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } => {
  const radians = (angleDeg * Math.PI) / 180;
  const radius =
    Math.max(viewportWidth, viewportHeight) * NOCTURNE_HORIZON_RADIUS_SCALE;
  return {
    x: viewportWidth * 0.5 + Math.cos(radians) * radius,
    y: viewportHeight * 0.5 + Math.sin(radians) * radius,
  };
};

/** The settings each rig owns; a reset touches only its own. */
export const DAY_LAMP_SETTINGS = [
  "heightPx",
  "kelvin",
  "poolRadiusPx",
  "roomDim",
] as const satisfies readonly (keyof LampConfig)[];

export const NIGHT_LAMP_SETTINGS = [
  "nocturneAngleDeg",
  "nocturneElevationPx",
  "nocturneGlow",
  "nocturneKelvin",
] as const satisfies readonly (keyof LampConfig)[];

/** Copies the listed settings from `source` over `config`. */
export const copyLampSettings = (
  config: LampConfig,
  source: LampConfig,
  settings: readonly (keyof LampConfig)[]
): LampConfig => {
  const next: LampConfig = { ...config };
  for (const setting of settings) {
    Object.assign(next, { [setting]: source[setting] });
  }
  return next;
};
