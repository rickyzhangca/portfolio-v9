import {
  ArrowUUpLeftIcon,
  LightbulbIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react";
import { useAtom } from "jotai";
import { type ComponentType, useCallback, useState } from "react";
import { isDeskLampSupported } from "@/components/lighting/desk-lamp";
import {
  ToolbarButton,
  ToolbarGroup,
  ToolbarList,
  ToolbarPanel,
  ToolbarRoot,
  ToolbarSeparator,
  ToolbarTrigger,
} from "@/components/toolbar/toolbar";
import { lightingModeAtom } from "@/context/atoms";
import { AnalyticsEvents, track } from "@/lib/analytics";

const loadControlPanel = () =>
  import("./canvas-control-panel").then((module) => module.CanvasControlPanel);

const PLAYGROUND = "playground";
const ICON_SIZE = 16;

// Single-weight paths for Phosphor's MoonStars (avoids pulling all 6 icon weights into Home's initial bundle).
const MOON_STARS_PREFIX =
  "M240,96a8,8,0,0,1-8,8H216v16a8,8,0,0,1-16,0V104H184a8,8,0,0,1,0-16h16V72a8,8,0,0,1,16,0V88h16A8,8,0,0,1,240,96ZM144,56h8v8a8,8,0,0,0,16,0V56h8a8,8,0,0,0,0-16h-8V32a8,8,0,0,0-16,0v8h-8a8,8,0,0,0,0,16Z";
const MOON_REGULAR_CRESCENT =
  "m72.77,97a8,8,0,0,1,1.43,8A96,96,0,1,1,95.07,37.8a8,8,0,0,1,10.6,9.06A88.07,88.07,0,0,0,209.14,150.33,8,8,0,0,1,216.77,153Zm-19.39,14.88c-1.79.09-3.59.14-5.38.14A104.11,104.11,0,0,1,88,64c0-1.79,0-3.59.14-5.38A80,80,0,1,0,197.38,167.86Z";
const MOON_FILL_CRESCENT =
  "m65.14,94.33A88.07,88.07,0,0,1,105.67,46.86a8,8,0,0,0-10.6-9.06A96,96,0,1,0,218.2,160.93a8,8,0,0,0-9.06-10.6Z";

interface CanvasControlsProps {
  isResetDisabled?: boolean;
  onReset: () => void;
  onResetPositions: () => void;
}

export const CanvasControls = ({
  onReset,
  isResetDisabled,
  onResetPositions,
}: CanvasControlsProps) => {
  const [openPanel, setOpenPanel] = useState<string | null>(null);
  const [lightingMode, setLightingMode] = useAtom(lightingModeAtom);
  const [canLight] = useState(isDeskLampSupported);
  const isLampMode = lightingMode === "lamp";
  const isNocturneMode = lightingMode === "nocturne";
  const toggleLamp = useCallback(
    () => setLightingMode((mode) => (mode === "lamp" ? "off" : "lamp")),
    [setLightingMode]
  );
  const toggleNocturne = useCallback(
    () => setLightingMode((mode) => (mode === "nocturne" ? "off" : "nocturne")),
    [setLightingMode]
  );
  // Fetch the playground while the pointer heads for it, so the blob opens
  // straight to its content. Kept in state rather than React.lazy, which
  // suspends once even for a loaded chunk and made the first open grow twice.
  const [ControlPanel, setControlPanel] = useState<ComponentType | null>(null);
  const preloadPanel = useCallback(() => {
    loadControlPanel().then((panel) => setControlPanel(() => panel));
  }, []);
  const handlePanelChange = useCallback(
    (next: string | null) => {
      if (next !== null) {
        preloadPanel();
      }
      setOpenPanel(next);
    },
    [preloadPanel]
  );

  const handleReset = () => {
    track(AnalyticsEvents.CANVAS_VIEW_RESET, { zoom_level: 1 });
    track(AnalyticsEvents.CANVAS_POSITION_RESET);
    onReset();
    onResetPositions();
  };

  return (
    <div className="no-pan fixed right-3 bottom-3 z-50" data-no-collapse>
      <ToolbarRoot
        dark={isNocturneMode}
        onValueChange={handlePanelChange}
        side="left"
        value={openPanel}
      >
        <ToolbarList aria-label="Canvas controls">
          {canLight ? (
            <ToolbarGroup aria-label="Lighting">
              <ToolbarButton
                active={isLampMode}
                aria-pressed={isLampMode}
                label="Realistic lighting"
                onClick={toggleLamp}
              >
                <LightbulbIcon
                  size={ICON_SIZE}
                  weight={isLampMode ? "fill" : "regular"}
                />
              </ToolbarButton>
              <ToolbarSeparator />
              <ToolbarButton
                active={isNocturneMode}
                aria-pressed={isNocturneMode}
                label="Nocturne backlit mode"
                onClick={toggleNocturne}
              >
                <svg
                  aria-hidden="true"
                  fill="currentColor"
                  height={ICON_SIZE}
                  viewBox="0 0 256 256"
                  width={ICON_SIZE}
                >
                  <path
                    d={`${MOON_STARS_PREFIX}${isNocturneMode ? MOON_FILL_CRESCENT : MOON_REGULAR_CRESCENT}`}
                  />
                </svg>
              </ToolbarButton>
            </ToolbarGroup>
          ) : null}
          <ToolbarGroup aria-label="Canvas">
            <ToolbarTrigger
              label="Open playground"
              onFocus={preloadPanel}
              onPointerEnter={preloadPanel}
              value={PLAYGROUND}
            >
              <SlidersHorizontalIcon size={ICON_SIZE} />
            </ToolbarTrigger>
            <ToolbarSeparator />
            <ToolbarButton
              disabled={isResetDisabled}
              label="Reset canvas"
              onClick={handleReset}
            >
              <ArrowUUpLeftIcon size={ICON_SIZE} />
            </ToolbarButton>
          </ToolbarGroup>
        </ToolbarList>
        <ToolbarPanel label="Playground" value={PLAYGROUND}>
          {ControlPanel ? (
            <ControlPanel />
          ) : (
            <div className="w-60 px-4 py-3" role="status">
              Loading playground...
            </div>
          )}
        </ToolbarPanel>
      </ToolbarRoot>
    </div>
  );
};
