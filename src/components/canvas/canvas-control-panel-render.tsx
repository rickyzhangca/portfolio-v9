import { useAtom } from "jotai";
import { useCallback } from "react";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { renderOverlaysAtom, renderPassAtom } from "@/context/atoms";
import {
  hasRenderOverlay,
  NO_RENDER_OVERLAYS,
  type RenderOverlay,
  type RenderPass,
} from "@/lib/render-pass";
import { CanvasControlActions } from "./canvas-control-actions";
import { RadioOption } from "./canvas-control-panel-radio";
import { FIELDSET, SECTION_LABEL } from "./canvas-control-panel-shared";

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
export const RenderPanel = () => {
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
