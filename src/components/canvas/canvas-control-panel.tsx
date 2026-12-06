import { useAtom, useAtomValue } from "jotai";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { deskLampAtom, repulsionConfigAtom } from "@/context/atoms";
import { DEFAULT_REPULSION_CONFIG } from "@/lib/repulsion";
import { tw } from "@/lib/utils";
import { CanvasControlActions } from "./canvas-control-actions";
import { CanvasControlLightPanel } from "./canvas-control-light-panel";
import { CanvasControlSlider } from "./canvas-control-slider";

type PlaygroundTab = "light" | "repulsion";

const formatPx = (value: number) => `${value}px`;
/** The playground's controls speak at medium weight, the kit's tabs included. */
const PANEL_TABS = "[&_[role=radio]]:!font-medium";
/**
 * The previews sit in the popover's own tone, bleeding through its padding
 * nearly to its edges: they stop 1.5px short, so the glass's own hairline
 * rim runs unbroken past them.
 */
const PREVIEW_WELL =
  "relative -mx-[calc(0.75rem_-_1.5px)] h-48 overflow-hidden bg-current/[0.06]";

interface TabPanelProps {
  children: ReactNode;
  isActive: boolean;
}

/**
 * Every tab's panel shares one grid cell, the hidden ones invisible and
 * inert, so the popover keeps the tallest panel's height on every tab.
 */
const TabPanel = ({ children, isActive }: TabPanelProps) => (
  <div
    aria-hidden={isActive ? undefined : true}
    className={tw(
      "col-start-1 row-start-1 flex flex-col gap-3 [&>:last-child]:mt-auto",
      !isActive && "invisible"
    )}
    inert={!isActive}
  >
    {children}
  </div>
);

export const CanvasControlPanel = () => {
  const [config, setConfig] = useAtom(repulsionConfigAtom);
  const isLampOn = useAtomValue(deskLampAtom);
  const [selectedTab, setSelectedTab] = useState<PlaygroundTab>(
    isLampOn ? "light" : "repulsion"
  );
  // The Light tab exists only under the lamp.
  const activeTab =
    !isLampOn && selectedTab === "light" ? "repulsion" : selectedTab;
  const tabOptions = useMemo(
    () => [
      ...(isLampOn ? [{ label: "Light", value: "light" as const }] : []),
      { label: "Repulsion", value: "repulsion" as const },
    ],
    [isLampOn]
  );

  const isRepulsionModified =
    config.radiusPx !== DEFAULT_REPULSION_CONFIG.radiusPx ||
    config.strengthPx !== DEFAULT_REPULSION_CONFIG.strengthPx;

  const handleRadiusChange = useCallback(
    (value: number) =>
      setConfig((current) => ({
        ...current,
        radiusPx: value,
      })),
    [setConfig]
  );
  const handleStrengthChange = useCallback(
    (value: number) =>
      setConfig((current) => ({
        ...current,
        strengthPx: value,
      })),
    [setConfig]
  );
  const handleResetRepulsion = () => {
    setConfig({ ...DEFAULT_REPULSION_CONFIG });
  };

  return (
    // The popover's glass draws the panel's surface and shadow.
    <div className="flex flex-col gap-3">
      <div className="flex justify-center">
        <GlassTabs
          aria-label="Playground"
          className={PANEL_TABS}
          onValueChange={setSelectedTab}
          options={tabOptions}
          size="sm"
          value={activeTab}
        />
      </div>

      <div className="grid">
        {isLampOn ? (
          <TabPanel isActive={activeTab === "light"}>
            <CanvasControlLightPanel />
          </TabPanel>
        ) : null}

        <TabPanel isActive={activeTab === "repulsion"}>
          <div className={PREVIEW_WELL}>
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full outline outline-current/40"
              style={{
                width: config.radiusPx / 13,
                height: config.radiusPx / 13,
                minWidth: 36,
                minHeight: 36,
              }}
            />
            <div
              className="absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[repeating-linear-gradient(315deg,var(--pattern-fg)_0,var(--pattern-fg)_1px,transparent_0,transparent_50%)] bg-size-[8px_8px] bg-fixed opacity-20 [--pattern-fg:currentColor]"
              style={{
                width: config.radiusPx / 13,
                height: config.radiusPx / 13,
                minWidth: 36,
                minHeight: 36,
              }}
            />
            <div className="outline-accent absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full outline" />
            <div
              className="bg-accent absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                opacity: config.strengthPx / 5 / 100,
              }}
            />
          </div>

          <div className="flex flex-col gap-4 px-1">
            <CanvasControlSlider
              format={formatPx}
              label="Radius"
              max={2000}
              min={200}
              onChange={handleRadiusChange}
              step={100}
              value={config.radiusPx}
            />
            <CanvasControlSlider
              format={formatPx}
              label="Strength"
              max={500}
              min={0}
              onChange={handleStrengthChange}
              step={50}
              value={config.strengthPx}
            />
          </div>

          <CanvasControlActions
            isResetDisabled={!isRepulsionModified}
            onReset={handleResetRepulsion}
          />
        </TabPanel>
      </div>
    </div>
  );
};
