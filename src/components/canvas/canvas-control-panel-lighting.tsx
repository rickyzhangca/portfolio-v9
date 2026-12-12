import { useAtom, useAtomValue } from "jotai";
import { useCallback } from "react";
import { lampConfigAtom, lightingModeAtom } from "@/context/atoms";
import {
  copyLampSettings,
  DAY_LAMP_SETTINGS,
  DEFAULT_LAMP_CONFIG,
  NIGHT_LAMP_SETTINGS,
} from "@/lib/lamp-config";
import { CanvasControlActions } from "./canvas-control-actions";
import { LightDirectionDial } from "./canvas-control-light-dial";
import {
  DAY_KELVIN,
  DAY_KELVIN_SCALE,
  type LampSetting,
  LightSlider,
  NIGHT_KELVIN,
  NIGHT_KELVIN_SCALE,
  PERCENT,
  PLAIN,
} from "./canvas-control-panel-light-slider";

/** The active rig's light: the desk lamp by day, the horizon strip at night. */
export const LightingPanel = () => {
  const [config, setConfig] = useAtom(lampConfigAtom);
  const isNocturne = useAtomValue(lightingModeAtom) === "nocturne";
  const rigSettings = isNocturne ? NIGHT_LAMP_SETTINGS : DAY_LAMP_SETTINGS;

  const handleChange = useCallback(
    (setting: LampSetting, value: number) =>
      setConfig((current) => ({ ...current, [setting]: value })),
    [setConfig]
  );
  const handleReset = useCallback(
    () =>
      setConfig((current) =>
        copyLampSettings(current, DEFAULT_LAMP_CONFIG, rigSettings)
      ),
    [rigSettings, setConfig]
  );
  const isModified = rigSettings.some(
    (setting) => config[setting] !== DEFAULT_LAMP_CONFIG[setting]
  );

  return (
    <>
      {isNocturne ? <LightDirectionDial /> : null}
      {/* Each rig has its own controls: switching rigs mounts them afresh,
          so their values do not roll over from the other rig's. */}
      <div
        className="flex flex-col gap-4 px-1"
        key={isNocturne ? "night" : "day"}
      >
        {isNocturne ? (
          <>
            <LightSlider
              format={PLAIN}
              label="Height"
              max={180}
              min={36}
              onChange={handleChange}
              setting="nocturneElevationPx"
              step={6}
              suffix="px"
              value={config.nocturneElevationPx}
            />
            <LightSlider
              format={PLAIN}
              label="Colour temperature"
              max={NIGHT_KELVIN.max}
              min={NIGHT_KELVIN.min}
              onChange={handleChange}
              setting="nocturneKelvin"
              step={100}
              suffix="K"
              trackStops={NIGHT_KELVIN_SCALE}
              value={config.nocturneKelvin}
            />
            <LightSlider
              format={PERCENT}
              label="Backlight glow"
              max={2}
              min={0}
              onChange={handleChange}
              setting="nocturneGlow"
              step={0.05}
              value={config.nocturneGlow}
            />
          </>
        ) : (
          <>
            <div className="pt-1">
              <LightSlider
                format={PLAIN}
                label="Height"
                max={480}
                min={120}
                onChange={handleChange}
                setting="heightPx"
                step={20}
                suffix="px"
                value={config.heightPx}
              />
            </div>
            <LightSlider
              format={PLAIN}
              label="Pool size"
              max={1600}
              min={400}
              onChange={handleChange}
              setting="poolRadiusPx"
              step={50}
              suffix="px"
              value={config.poolRadiusPx}
            />
            <LightSlider
              format={PLAIN}
              label="Colour temperature"
              max={DAY_KELVIN.max}
              min={DAY_KELVIN.min}
              onChange={handleChange}
              setting="kelvin"
              step={100}
              suffix="K"
              trackStops={DAY_KELVIN_SCALE}
              value={config.kelvin}
            />
            <LightSlider
              format={PERCENT}
              label="Room dim"
              max={2.5}
              min={0}
              onChange={handleChange}
              setting="roomDim"
              step={0.1}
              value={config.roomDim}
            />
          </>
        )}
      </div>
      <CanvasControlActions
        isResetDisabled={!isModified}
        onReset={handleReset}
        resetLabel="Reset lighting"
      />
    </>
  );
};
