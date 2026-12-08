import type { Format } from "@number-flow/react";
import { useAtom, useAtomValue } from "jotai";
import { type ReactNode, useCallback, useState } from "react";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import {
  lampConfigAtom,
  lightingModeAtom,
  renderPassAtom,
} from "@/context/atoms";
import {
  getKelvinScaleStops,
  type KelvinScaleStop,
} from "@/lib/color-temperature";
import {
  copyLampSettings,
  DAY_LAMP_SETTINGS,
  DEFAULT_LAMP_CONFIG,
  type LampConfig,
  NEUTRAL_LAMP_KELVIN,
  NEUTRAL_NOCTURNE_KELVIN,
  NIGHT_LAMP_SETTINGS,
} from "@/lib/lamp-config";
import type { RenderPass } from "@/lib/render-pass";
import { tw } from "@/lib/utils";
import { CanvasControlActions } from "./canvas-control-actions";
import { LightDirectionDial } from "./canvas-control-light-dial";
import { CanvasControlSlider } from "./canvas-control-slider";

type PlaygroundTab = "lighting" | "render";

/** The playground's controls speak at medium weight, the kit's tabs included. */
const PANEL_TABS = "[&_[role=radio]]:!font-medium dark:!bg-black/50";
/**
 * The selected tab. At night the kit's neutral-700 pill on its 8% white
 * well all but vanished into the dark glass: the well sinks to 30% black and
 * the pill is translucent white with a top hairline, so it takes on the
 * glass's colour over any desk, as the well does. By day it is the kit's
 * white pill. The lens lands on the pill as it shows over the well (a local
 * change in `glass-lens.tsx`).
 */
const PANEL_TAB_HIGHLIGHT =
  "bg-white dark:bg-white/[0.16] dark:shadow-[0_1px_3px_rgb(0_0_0/0.3),inset_0_0.5px_0_rgb(255_255_255/0.22)]";

const TAB_OPTIONS = [
  { label: "Lighting", value: "lighting" },
  { label: "Render", value: "render" },
] as const satisfies readonly { label: string; value: PlaygroundTab }[];

const PASS_OPTIONS = [
  { label: "Final", value: "final" },
  { label: "Normals", value: "normals" },
] as const satisfies readonly { label: string; value: RenderPass }[];

const PASS_NOTES: Record<RenderPass, string> = {
  final: "The finished picture: every lit surface, shadow and the room.",
  normals:
    "Each lit surface's shading normal as colour, computed live: lift a card, press a key or open the zip and watch it change.",
};

type LampSetting = keyof LampConfig;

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

const LightSlider = ({ onChange, setting, ...props }: LightSliderProps) => {
  const handleChange = useCallback(
    (next: number) => onChange(setting, next),
    [onChange, setting]
  );
  return <CanvasControlSlider onChange={handleChange} {...props} />;
};

/** Plain integers: `10000K`, not `10,000K`. */
const PLAIN: Format = { useGrouping: false };
const PERCENT: Format = { maximumFractionDigits: 0, style: "percent" };

const DAY_KELVIN = { max: 6500, min: 2700 } as const;
const NIGHT_KELVIN = { max: 10_000, min: 2700 } as const;

/** Each colour temperature track, cream at its light's designed temperature. */
const DAY_KELVIN_SCALE = getKelvinScaleStops(
  DAY_KELVIN.min,
  DAY_KELVIN.max,
  NEUTRAL_LAMP_KELVIN
);
const NIGHT_KELVIN_SCALE = getKelvinScaleStops(
  NIGHT_KELVIN.min,
  NIGHT_KELVIN.max,
  NEUTRAL_NOCTURNE_KELVIN
);

interface TabPanelProps {
  children: ReactNode;
  className?: string;
  isActive: boolean;
}

/**
 * Every tab's panel shares one grid cell, the hidden ones invisible and
 * inert, so the popover keeps the tallest panel's height on every tab.
 */
const TabPanel = ({ children, isActive, className }: TabPanelProps) => (
  <div
    aria-hidden={isActive ? undefined : true}
    className={tw(
      "col-start-1 row-start-1 flex flex-col gap-3 [&>:last-child]:mt-auto",
      !isActive && "invisible",
      className
    )}
    inert={!isActive}
  >
    {children}
  </div>
);

/** The active rig's light: the desk lamp by day, the horizon strip at night. */
const LightingPanel = () => {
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
      />
    </>
  );
};

/** What the lit desk draws: the picture, or the geometry the lamp lights. */
const RenderPanel = () => {
  const [pass, setPass] = useAtom(renderPassAtom);
  const handleReset = useCallback(() => setPass("final"), [setPass]);
  return (
    <>
      <div className="flex justify-center">
        <GlassTabs
          aria-label="Render pass"
          className={PANEL_TABS}
          highlightClassName={PANEL_TAB_HIGHLIGHT}
          onValueChange={setPass}
          options={PASS_OPTIONS}
          size="sm"
          value={pass}
        />
      </div>
      <p className="px-1 text-[13px] leading-snug opacity-65">
        {PASS_NOTES[pass]}
      </p>
      <CanvasControlActions
        isResetDisabled={pass === "final"}
        onReset={handleReset}
      />
    </>
  );
};

/**
 * The playground: a small studio console for the desk behind it. Every
 * control changes the real scene at once, so there is no preview of its own.
 * Lighting tunes the active rig; Render switches what the lit surfaces draw.
 * It exists only under the lamp; the toolbar hides it otherwise.
 */
export const CanvasControlPanel = () => {
  const lightingMode = useAtomValue(lightingModeAtom);
  const [tab, setTab] = useState<PlaygroundTab>("lighting");

  if (lightingMode === "off") {
    return null;
  }

  return (
    // The popover's glass draws the panel's surface and shadow.
    <div className="flex flex-col gap-3">
      <div className="flex justify-center">
        <GlassTabs
          aria-label="Playground"
          className={PANEL_TABS}
          highlightClassName={PANEL_TAB_HIGHLIGHT}
          onValueChange={setTab}
          options={TAB_OPTIONS}
          size="sm"
          value={tab}
        />
      </div>
      <div className="grid">
        <TabPanel isActive={tab === "lighting"}>
          <LightingPanel />
        </TabPanel>
        <TabPanel isActive={tab === "render"}>
          <RenderPanel />
        </TabPanel>
      </div>
    </div>
  );
};
