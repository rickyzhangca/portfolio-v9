import { getKelvinTint } from "./color-temperature";
import { type LampConfig, NEUTRAL_LAMP_KELVIN } from "./lamp-config";

/**
 * The room's tone at each stop of the pool, as a share of its radius, at the
 * designed dimming: warm halogen white directly under the lamp crossing
 * smoothly into cool slate ambient at the room's outer edge (each stop keeps
 * channel spread <= 6 so normal-blend overlays stay within two levels of true
 * multiply without lifting dark ink).
 */
const ROOM_STOPS = [
  { at: 0, rgb: [255, 253, 250] },
  { at: 35, rgb: [251, 250, 247] },
  { at: 75, rgb: [226, 228, 231] },
  { at: 100, rgb: [211, 213, 216] },
] as const;

/**
 * One stop of the tone as a colour laid normally over the desk. A
 * mix-blend-mode over the whole page made the compositor render everything
 * under it into a pass of its own every frame the lamp moved, about a
 * sixteenth of the lamp's GPU time. Normal blending gives desk * (1 - alpha)
 * + colour, the same in every channel but for the colour, so the tone's
 * warmth, its spread between channels, cannot be multiplied in exactly.
 * Darkening by a third of the way from its darkest channel to its brightest,
 * and adding back half of what each channel stands above that, splits the
 * error evenly between white and black: at most a third of the spread, under
 * two levels at the designed dimming.
 */
const toOverlay = (tone: readonly number[]) => {
  const darkest = Math.min(...tone);
  const darken = (Math.max(...tone) + darkest * 2) / 3;
  const alpha = (255 - darken) / 255;
  if (alpha <= 0) {
    return "rgba(0, 0, 0, 0)";
  }
  const [red, green, blue] = tone.map((channel) =>
    Math.round(Math.max(0, channel - darken) / 2 / alpha)
  );
  return `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
};

/**
 * How far a stop takes on the lamp's colour: fully under the lamp, fading to
 * a trace in the room's corners, which the ambient light still holds.
 */
const TINT_WEIGHTS = [1, 0.9, 0.55, 0.3] as const;
/**
 * Share of the black body's colour the room takes. A full 2700K pool turned
 * the desk orange and white paper amber; at 0.45 a 2700K lamp was hard to
 * tell from the designed one.
 */
const TINT_STRENGTH = 0.7;

export interface RoomGradientStop {
  color: string;
  offset: number;
}

type RoomConfig = Pick<LampConfig, "poolRadiusPx" | "roomDim"> &
  Partial<Pick<LampConfig, "kelvin">>;

/**
 * The room's overlay stops, with `offset` in `[0, 1]` matching `ROOM_STOPS`.
 * `roomDim` scales each stop's distance from white; `kelvin` tints the pool
 * toward that colour temperature, most under the lamp.
 */
export const getRoomGradientStops = ({
  kelvin = NEUTRAL_LAMP_KELVIN,
  roomDim,
}: RoomConfig): RoomGradientStop[] => {
  const tint =
    kelvin === NEUTRAL_LAMP_KELVIN
      ? null
      : getKelvinTint(kelvin, NEUTRAL_LAMP_KELVIN);
  return ROOM_STOPS.map(({ at, rgb }, index) => {
    const share = TINT_STRENGTH * TINT_WEIGHTS[index];
    const tone = rgb.map((channel, channelIndex) => {
      const dimmed = Math.max(0, 255 - (255 - channel) * roomDim);
      const multiplier = tint ? 1 - share * (1 - tint[channelIndex]) : 1;
      return Math.round(dimmed * multiplier);
    });
    return { color: toOverlay(tone), offset: at / 100 };
  });
};

/**
 * The dimmed room as a radial gradient centered at `center` (a CSS
 * position), laid over the desk with normal blending. `roomDim` scales each
 * stop's distance from white.
 */
export const getRoomGradient = (config: RoomConfig, center: string) => {
  const stops = getRoomGradientStops(config).map(
    ({ color, offset }) => `${color} ${Math.round(offset * 100)}%`
  );
  return `radial-gradient(circle ${config.poolRadiusPx}px at ${center}, ${stops.join(", ")})`;
};
