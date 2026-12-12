import { useAtom, useAtomValue } from "jotai";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { lightingModeAtom, playgroundTabAtom } from "@/context/atoms";
import { LightingPanel } from "./canvas-control-panel-lighting";
import { RenderPanel } from "./canvas-control-panel-render";
import { TabPanel } from "./canvas-control-panel-shared";
import { VariantsPanel } from "./canvas-control-panel-variants";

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
