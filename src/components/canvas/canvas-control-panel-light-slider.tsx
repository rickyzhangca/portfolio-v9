import type { Format } from "@number-flow/react";
import { useCallback } from "react";
import {
  getKelvinScaleStops,
  type KelvinScaleStop,
} from "@/lib/color-temperature";
import {
  type LampConfig,
  NEUTRAL_LAMP_KELVIN,
  NEUTRAL_NOCTURNE_KELVIN,
} from "@/lib/lamp-config";
import { CanvasControlSlider } from "./canvas-control-slider";

export type LampSetting = keyof LampConfig;

interface LightSliderProps {
  format?: Format;
  label: string;
  max: number;
  min: number;
  onChange: (setting: LampSetting, value: number) => void;
  setting: LampSetting;
  step: number;
  suffix?: string;
  trackStops?: readonly KelvinScaleStop[];
  value: number;
}

export const LightSlider = ({
  onChange,
  setting,
  ...props
}: LightSliderProps) => {
  const handleChange = useCallback(
    (next: number) => onChange(setting, next),
    [onChange, setting]
  );
  return <CanvasControlSlider onChange={handleChange} {...props} />;
};

/** Plain integers: `10000K`, not `10,000K`. */
export const PLAIN: Format = { useGrouping: false };
export const PERCENT: Format = { maximumFractionDigits: 0, style: "percent" };

export const DAY_KELVIN = { max: 6500, min: 2700 } as const;
export const NIGHT_KELVIN = { max: 10_000, min: 2700 } as const;

/** Each colour temperature track, cream at its light's designed temperature. */
export const DAY_KELVIN_SCALE = getKelvinScaleStops(
  DAY_KELVIN.min,
  DAY_KELVIN.max,
  NEUTRAL_LAMP_KELVIN
);
export const NIGHT_KELVIN_SCALE = getKelvinScaleStops(
  NIGHT_KELVIN.min,
  NIGHT_KELVIN.max,
  NEUTRAL_NOCTURNE_KELVIN
);
