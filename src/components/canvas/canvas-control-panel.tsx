import type { Format } from "@number-flow/react";
import { useAtom, useAtomValue } from "jotai";
import { type ReactNode, useCallback, useState } from "react";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import {
  lampConfigAtom,
  lightingModeAtom,
  paperPlaneVariantAtom,
  playgroundTabAtom,
  renderOverlaysAtom,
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
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  PAPER_PLANE_VARIANTS,
} from "@/lib/origami-plane";
import {
  hasRenderOverlay,
  NO_RENDER_OVERLAYS,
  type RenderOverlay,
  type RenderPass,
} from "@/lib/render-pass";
import { tw } from "@/lib/utils";
import { CanvasControlActions } from "./canvas-control-actions";
import { LightDirectionDial } from "./canvas-control-light-dial";
import { CanvasControlSlider } from "./canvas-control-slider";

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
  { label: "Variants", value: "variants" },
] as const;

const PASS_OPTIONS = [
  { label: "Final", value: "final" },
  { label: "Clay", value: "clay" },
  { label: "Normals", value: "normals" },
  { label: "Albedo", value: "albedo" },
  { label: "Occlusion", value: "occlusion" },
  { label: "Height", value: "height" },
] as const satisfies readonly { label: string; value: RenderPass }[];

const OVERLAY_OPTIONS = [
  { label: "Shadow proxies", value: "proxies" },
  { label: "Light rig", value: "rig" },
  { label: "Redraws", value: "redraws" },
  { label: "Resolution", value: "resolution" },
] as const satisfies readonly { label: string; value: RenderOverlay }[];

/** Each group of the Render panel, without the browser's fieldset frame. */
const FIELDSET = "m-0 min-w-0 border-0 p-0";

/** A small heading over each group of the Render panel. */
const SECTION_LABEL = "mb-2.5 px-1 text-[13px] font-medium opacity-50";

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
        resetLabel="Reset lighting"
      />
    </>
  );
};

interface RadioOptionProps<Value extends string> {
  isActive: boolean;
  label: string;
  onSelect: (value: Value) => void;
  value: Value;
}

/**
 * One exclusive option as a round glass checkbox (behaves as a radio: checking
 * one selects it, and unchecking the active one is refused). The kit's checkbox
 * keeps its own state, so a refused press remounts it (`key`) to stay checked.
 */
const RadioOption = <Value extends string>({
  isActive,
  label,
  onSelect,
  value,
}: RadioOptionProps<Value>) => {
  const [refusals, setRefusals] = useState(0);
  const handleChange = useCallback(
    (checked: boolean) => {
      if (checked) {
        onSelect(value);
      } else {
        setRefusals((count) => count + 1);
      }
    },
    [onSelect, value]
  );
  return (
    <div className="w-fit [&_label]:-ml-3 [&_label]:pl-3">
      <Checkbox
        checked={isActive}
        key={refusals}
        label={label}
        onChange={handleChange}
        shape="circle"
        size="sm"
      />
    </div>
  );
};

interface OverlayOptionProps {
  isOn: boolean;
  label: string;
  onToggle: (overlay: RenderOverlay, isOn: boolean) => void;
  value: RenderOverlay;
}

const OverlayOption = ({
  isOn,
  label,
  onToggle,
  value,
}: OverlayOptionProps) => {
  const handleChange = useCallback(
    (checked: boolean) => onToggle(value, checked),
    [onToggle, value]
  );
  return (
    // The kit's switch is inline: stretch it so labels and tracks line up.
    <div className="flex px-1 [&>div]:w-full [&>div]:justify-between">
      <Switch
        checked={isOn}
        label={label}
        labelSide="left"
        onChange={handleChange}
        size="sm"
      />
    </div>
  );
};

/**
 * What the lit desk draws: one shading pass (the picture, or the geometry,
 * colour, occlusion or height the lamp lights), and any overlays over it.
 */
const RenderPanel = () => {
  const [pass, setPass] = useAtom(renderPassAtom);
  const [overlays, setOverlays] = useAtom(renderOverlaysAtom);
  const handleToggle = useCallback(
    (overlay: RenderOverlay, isOn: boolean) =>
      setOverlays((current) => ({ ...current, [overlay]: isOn })),
    [setOverlays]
  );
  const handleReset = useCallback(() => {
    setPass("final");
    setOverlays(NO_RENDER_OVERLAYS);
  }, [setOverlays, setPass]);
  return (
    <>
      <fieldset className={FIELDSET}>
        <legend className={SECTION_LABEL}>Shading</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1">
          {PASS_OPTIONS.map((option) => (
            <RadioOption
              isActive={pass === option.value}
              key={option.value}
              label={option.label}
              onSelect={setPass}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className={FIELDSET}>
        <legend className={SECTION_LABEL}>Overlays</legend>
        <div className="flex flex-col gap-2.5">
          {OVERLAY_OPTIONS.map((option) => (
            <OverlayOption
              isOn={overlays[option.value]}
              key={option.value}
              label={option.label}
              onToggle={handleToggle}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <CanvasControlActions
        isResetDisabled={pass === "final" && !hasRenderOverlay(overlays)}
        onReset={handleReset}
        resetLabel="Reset render"
      />
    </>
  );
};

/**
 * Physical variants for objects on the desk (starting with the folded paper
 * airplane model, which unfolds into a flat sheet and refolds live).
 */
const VariantsPanel = () => {
  const [planeVariant, setPlaneVariant] = useAtom(paperPlaneVariantAtom);
  const handleReset = useCallback(() => {
    setPlaneVariant(DEFAULT_PAPER_PLANE_VARIANT);
  }, [setPlaneVariant]);

  return (
    <>
      <fieldset className={FIELDSET}>
        <legend className={SECTION_LABEL}>Paper airplane</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1">
          {PAPER_PLANE_VARIANTS.map((option) => (
            <RadioOption
              isActive={planeVariant === option.value}
              key={option.value}
              label={option.label}
              onSelect={setPlaneVariant}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <CanvasControlActions
        isResetDisabled={planeVariant === DEFAULT_PAPER_PLANE_VARIANT}
        onReset={handleReset}
        resetLabel="Reset variants"
      />
    </>
  );
};

/**
 * The playground: a small studio console for the desk behind it. Every
 * control changes the real scene at once, so there is no preview of its own.
 * Lighting tunes the active rig; Render switches what the lit surfaces draw;
 * Variants swaps physical object variations on the desk.
 * It exists only under the lamp; the toolbar hides it otherwise.
 */
export const CanvasControlPanel = () => {
  const lightingMode = useAtomValue(lightingModeAtom);
  const [tab, setTab] = useAtom(playgroundTabAtom);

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
        <TabPanel isActive={tab === "variants"}>
          <VariantsPanel />
        </TabPanel>
      </div>
    </div>
  );
};
