/** Colour temperature as colour: black-body tints for the lamp and the strip. */

/**
 * A black body's colour at `kelvin`, in 0..255 sRGB channels (Tanner
 * Helland's fit to the CIE data, good from 1000K to 40000K).
 */
export const kelvinToRgb = (kelvin: number): [number, number, number] => {
  const t = kelvin / 100;
  const clamp = (value: number) => Math.min(255, Math.max(0, value));
  const red = t <= 66 ? 255 : 329.698_727_446 * (t - 60) ** -0.133_204_759_2;
  const green =
    t <= 66
      ? 99.470_802_586_1 * Math.log(t) - 161.119_568_166_1
      : 288.122_169_528_3 * (t - 60) ** -0.075_514_849_2;
  let blue = 255;
  if (t < 66) {
    blue =
      t <= 19 ? 0 : 138.517_731_223_1 * Math.log(t - 10) - 305.044_792_730_7;
  }
  return [clamp(red), clamp(green), clamp(blue)];
};

/**
 * Per-channel multipliers (each at most 1) that move a tone designed at
 * `neutralKelvin` to `kelvin`.
 */
export const getKelvinTint = (
  kelvin: number,
  neutralKelvin: number
): [number, number, number] => {
  const target = kelvinToRgb(kelvin);
  const neutral = kelvinToRgb(neutralKelvin);
  const ratios = target.map((channel, index) => channel / neutral[index]);
  const peak = Math.max(...ratios);
  const [red, green, blue] = ratios.map((ratio) => ratio / peak);
  return [red, green, blue];
};

/**
 * Share of the black body's shift a light takes. The full shift from the
 * strip's 6500K to 2700K lit the obsidian desk orange; most of it reads as a
 * tungsten tube.
 */
const LIGHT_TINT_STRENGTH = 0.8;

/**
 * Linear multipliers for a light designed at `neutralKelvin` burning at
 * `kelvin`, scaled to keep its luminance: changing the colour temperature
 * changes the light's colour, never how bright it is.
 */
export const getKelvinLightTint = (
  kelvin: number,
  neutralKelvin: number
): [number, number, number] => {
  if (kelvin === neutralKelvin) {
    return [1, 1, 1];
  }
  const tint = getKelvinTint(kelvin, neutralKelvin).map(
    (channel) => 1 - LIGHT_TINT_STRENGTH * (1 - channel)
  );
  const luma = 0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2];
  const [red, green, blue] = tint.map((channel) => channel / luma);
  return [red, green, blue];
};

export interface KelvinScaleStop {
  color: string;
  /** Where along the scale, 0 at `min` to 1 at `max`. */
  offset: number;
}

type Rgb = readonly [number, number, number];

/**
 * The scale's three anchors. A black body only pales from orange to white
 * and then a faint blue, which a track would barely show, so the scale reads
 * as a control does: amber warmer than the light's own temperature, cream at
 * it, blue cooler.
 */
const SCALE_WARM: Rgb = [255, 172, 56];
const SCALE_NEUTRAL: Rgb = [255, 241, 220];
const SCALE_COOL: Rgb = [104, 156, 255];

const SCALE_STOPS = 9;

const mix = (from: Rgb, to: Rgb, amount: number) => {
  const share = Math.min(1, Math.max(0, amount));
  return from.map((channel, index) =>
    Math.round(channel + (to[index] - channel) * share)
  );
};

/**
 * Colour stops for a colour temperature slider from `min` to `max` kelvin,
 * evenly spaced as its track is. Colour follows mireds (a million over
 * kelvin), the scale on which equal steps look equally far apart, so the
 * warm end changes faster than the cool one, as the light does.
 */
export const getKelvinScaleStops = (
  min: number,
  max: number,
  neutralKelvin: number
): KelvinScaleStop[] => {
  const mired = (kelvin: number) => 1_000_000 / kelvin;
  const neutral = mired(neutralKelvin);
  return Array.from({ length: SCALE_STOPS }, (_, index) => {
    const offset = index / (SCALE_STOPS - 1);
    const value = mired(min + (max - min) * offset);
    const [red, green, blue] =
      value >= neutral
        ? mix(
            SCALE_NEUTRAL,
            SCALE_WARM,
            (value - neutral) / (mired(min) - neutral || 1)
          )
        : mix(
            SCALE_NEUTRAL,
            SCALE_COOL,
            (neutral - value) / (neutral - mired(max) || 1)
          );
    return { color: `rgb(${red}, ${green}, ${blue})`, offset };
  });
};
