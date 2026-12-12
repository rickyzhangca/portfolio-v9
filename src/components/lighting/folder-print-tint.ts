const LUT_BINS = 4096;
const DIRECT_EVALUATION = 255;

const toneCurve = (
  offset: number,
  gain: number,
  gamma: number,
  multiplier: number
) => {
  const evaluate = (value: number) =>
    Math.round(offset + value ** gamma * gain * multiplier);
  const lut = new Uint8Array(LUT_BINS);
  let low = evaluate(0);
  for (let bin = 0; bin < LUT_BINS; bin += 1) {
    const high = evaluate((bin + 1) / LUT_BINS);
    // Use the exact curve where a bin crosses an 8-bit rounding boundary.
    lut[bin] = low === high ? low : DIRECT_EVALUATION;
    low = high;
  }
  return (value: number) => {
    const result = lut[Math.min(LUT_BINS - 1, Math.floor(value * LUT_BINS))];
    return result === DIRECT_EVALUATION ? evaluate(value) : result;
  };
};

const printTones = (gain: number, gamma: number) =>
  [
    toneCurve(8, gain, gamma, 220),
    toneCurve(14, gain, gamma, 222),
    toneCurve(18, gain, gamma, 224),
  ] as const;

let lightTones: ReturnType<typeof printTones> | undefined;
let darkTones: ReturnType<typeof printTones> | undefined;

const getTones = (light: boolean) => {
  if (light) {
    lightTones ??= printTones(0.34, 1.55);
    return lightTones;
  }
  darkTones ??= printTones(0.28, 1.45);
  return darkTones;
};

export const tintFolderPrint = (data: Uint8ClampedArray) => {
  let lumaSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    lumaSum +=
      (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  }
  const light = lumaSum / Math.max(1, data.length / 4) > 0.45;
  const [red, green, blue] = getTones(light);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    data[i] = red(luma + (r - luma) * 0.22);
    data[i + 1] = green(luma + (g - luma) * 0.22);
    data[i + 2] = blue(luma + (b - luma) * 0.22);
  }
};
