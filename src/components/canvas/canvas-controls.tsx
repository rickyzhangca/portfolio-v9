import { LampIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { useAtom, useAtomValue } from "jotai";
import {
  type ComponentType,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import {
  GlassPopover,
  GlassPopoverContent,
  type GlassPopoverProps,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { resolveLightingMode } from "@/hooks/use-color-scheme";
import { isLocalDevHost } from "@/lib/dev-host";
import { ColorSchemeControl } from "./canvas-controls-scheme";
import { ICON_BUTTON, TOOLBAR } from "./canvas-controls-styles";
import { setGlassNight } from "./playground-glass";
import { prepareTabularFigures } from "./playground-sweep";

const loadControlPanel = () =>
  import("./canvas-control-panel").then((module) => module.CanvasControlPanel);

/**
 * Debugging aid, on local hosts only: switches the lamp on (in the chosen
 * scheme) or off, so the plain DOM rendering that browsers without the lamp
 * get can be checked beside the lit one. Shown only where WebGPU exists;
 * Firefox can still use `?lamp=force` with WebGPU enabled.
 */
const LampDebugToggle = () => {
  const [lightingMode, setLightingMode] = useAtom(lightingModeAtom);
  const scheme = useAtomValue(colorSchemeAtom);
  const isLit = lightingMode !== "off";
  const handleClick = useCallback(() => {
    setLightingMode(isLit ? "off" : resolveLightingMode(scheme));
  }, [isLit, scheme, setLightingMode]);

  return (
    <GlassButton
      aria-label="Lamp mode (localhost only)"
      aria-pressed={isLit}
      className={ICON_BUTTON}
      onClick={handleClick}
      title="Lamp mode (localhost only)"
    >
      <LampIcon size={16} weight={isLit ? "fill" : "bold"} />
    </GlassButton>
  );
};

const canDebugLamp = () =>
  typeof window !== "undefined" &&
  isLocalDevHost(window.location.hostname) &&
  "gpu" in navigator;

export const CanvasControls = () => {
  const lightingMode = useAtomValue(lightingModeAtom);
  const isLit = lightingMode !== "off";
  const isNight = lightingMode === "nocturne";
  useLayoutEffect(() => setGlassNight(isNight), [isNight]);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [showLampToggle] = useState(canDebugLamp);

  // The glass reads light or dark from what it sits on only when it is laid
  // out, resized, changed itself or hovered, never when the page turns. After
  // a reload at night it could read the page before Nocturne darkened it and
  // stay white until hovered. So when the root's scheme class changes, every
  // glass in the toolbar reads again (the kit's own `glass-measure` event),
  // against the toolbar's wash, which has already turned.
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) {
      return;
    }
    let frame = 0;
    const remeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const host of toolbar.querySelectorAll("[data-glass-host]")) {
          host.dispatchEvent(new Event("glass-measure"));
        }
      });
    };
    const observer = new MutationObserver(remeasure);
    observer.observe(document.documentElement, {
      attributeFilter: ["class"],
      attributes: true,
    });
    remeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  // Fetch the playground while the pointer heads for it, so the popover
  // unfolds straight into its content. Kept in state rather than React.lazy,
  // which suspends once even for a loaded chunk.
  const [ControlPanel, setControlPanel] = useState<ComponentType | null>(null);
  const preloadPanel = useCallback(() => {
    loadControlPanel().then((panel) => setControlPanel(() => panel));
    prepareTabularFigures();
  }, []);
  // The playground stays open while the column's other controls are used:
  // switching the scheme changes what it tunes (day or night rig), so it
  // updates in place rather than closing under the press. Pressing its own
  // button still closes it ("trigger-press", not an outside press).
  const handlePlaygroundOpenChange = useCallback<
    NonNullable<GlassPopoverProps["onOpenChange"]>
  >(
    (open, details) => {
      preloadPanel();
      if (open) {
        return;
      }
      const toolbar = toolbarRef.current;
      let target: EventTarget | null | undefined = null;
      if (details.reason === "focus-out") {
        target = (details.event as FocusEvent | undefined)?.relatedTarget;
      } else if (details.reason === "outside-press") {
        target = details.event?.target;
      }
      if (toolbar && target instanceof Node && toolbar.contains(target)) {
        details.cancel();
      }
    },
    [preloadPanel]
  );

  return (
    <div
      aria-label="Canvas controls"
      className={TOOLBAR}
      data-no-collapse
      ref={toolbarRef}
      role="toolbar"
    >
      {/* The playground heads the column and opens upward, over the desk.
          It is a console for the lamp, so it exists only under the lamp. */}
      {isLit ? (
        <GlassPopover
          from="top"
          onOpenChange={handlePlaygroundOpenChange}
          tempo="quick"
        >
          <GlassPopoverTrigger
            aria-label="Open playground"
            className={ICON_BUTTON}
            onFocus={preloadPanel}
            onPointerEnter={preloadPanel}
          >
            <SlidersHorizontalIcon size={16} weight="bold" />
          </GlassPopoverTrigger>
          <GlassPopoverContent
            align="end"
            aria-label="Playground"
            className="playground-popover !w-[18.5rem] !p-3"
            over="edge"
            side="top"
          >
            {ControlPanel ? (
              <ControlPanel />
            ) : (
              <div className="px-1 py-2 text-sm" role="status">
                Loading playground...
              </div>
            )}
          </GlassPopoverContent>
        </GlassPopover>
      ) : null}
      {isLit ? <ColorSchemeControl /> : null}
      {/* The local lamp switch sits at the foot, so it stays put when it
          turns the lamp off and the lamp's controls above it go. */}
      {showLampToggle ? <LampDebugToggle /> : null}
    </div>
  );
};
