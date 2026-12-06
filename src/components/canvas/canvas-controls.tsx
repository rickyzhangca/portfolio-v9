import {
  LampIcon,
  MoonIcon,
  SlidersHorizontalIcon,
  SunIcon,
} from "@phosphor-icons/react";
import { useAtom, useAtomValue } from "jotai";
import {
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassCard } from "@/components/liquid-glass/glass-card";
import type { GlassOptics } from "@/components/liquid-glass/glass-layer";
import {
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { resolveLightingMode } from "@/hooks/use-color-scheme";
import type { ColorScheme } from "@/lib/color-scheme";
import { isLocalDevHost } from "@/lib/dev-host";
import { tw } from "@/lib/utils";
import { setGlassNight } from "./playground-glass";

const loadControlPanel = () =>
  import("./canvas-control-panel").then((module) => module.CanvasControlPanel);

/** 40px glass circles, grown to 44px touch targets on coarse pointers. */
const ICON_BUTTON =
  "!h-10 !w-10 !px-0 pointer-coarse:!h-11 pointer-coarse:!w-11";
/**
 * The kit's tabs stood upright with square 32px items (36px on coarse
 * pointers). Their grey well stays: on the card's white glass it is what
 * sets off the white lens. At the kit's 16px the sun (its disc ringed by
 * thin rays) and the 13px "A" read smaller than the moon and the playground
 * icon beside them, so they are drawn at 17px and 15px. At night the well
 * is fainter (3% white, not 8%): on the black glass the grey lens reads
 * without it, and at 8% the control looked lighter than the button below.
 */
const SCHEME_TABS =
  "flex-col [&_[role=radio]]:!w-8 [&_[role=radio]]:!px-0 pointer-coarse:[&_[role=radio]]:!h-9 pointer-coarse:[&_[role=radio]]:!w-9 [&_[aria-label=Light]_svg]:!size-[17px] [&_[aria-label=Auto]]:!text-[15px] dark:!bg-white/[0.03]";
/**
 * A still glass card behind the tabs, as the kit's card draws it: it frosts
 * what is behind and does not swell or light under the pointer, since the
 * tabs are the control. `touch-none`: a vertical drag moves the selection
 * instead of the canvas.
 */
const SCHEME_CARD = "inline-flex touch-none flex-col rounded-full";
/**
 * Dark glass as the playground button wears it: the kit's black tint, where
 * the card's own is a lighter grey (#282828) with a white line at 45% inside
 * its rim, which read as a different, lighter material beside the button.
 * A faint line keeps the card's edge on the night desk.
 */
const SCHEME_CARD_OPTICS: GlassOptics = {
  dark: { borderAlpha: 0.12, tint: 0.6, tintColor: "#000000" },
};
/**
 * What the lens reads as the page behind it: the nearest background, alpha
 * ignored. The page's own glides with the lamp for ~450ms and was still the
 * old scheme when the selection changed, so the pressed lens showed the
 * scheme just left. This near-invisible wash flips with `dark` at once.
 */
const SCHEME_SURFACE = "rounded-full bg-white/[0.01] dark:bg-black/[0.01]";
/**
 * The column of controls. Its near-invisible wash is, as for the tabs, what
 * the glass reads as the page behind it: it turns with `dark` at once, where
 * the page's own background glides with the lamp.
 */
const TOOLBAR =
  "no-pan fixed right-3 bottom-3 z-50 flex flex-col items-center gap-2 bg-white/[0.01] dark:bg-black/[0.01]";
/**
 * When a press changes the selection, the kit moves the flat highlight to
 * the new option at once and hides it only once the lens has drawn its first
 * frame, two or three frames later, with the lens setting off from the old
 * option: the pill flashed at the destination and back before it slid. Until
 * the lens draws, the destination's highlight stays hidden and the option
 * just left wears the same pill (the highlight's own colours), so the pill
 * stays put until the lens takes it. Both rules end as the lens appears.
 */
const LAUNCH_HIDE =
  "[&:not([data-glass-moving])_[data-glass-highlight]]:opacity-0";
const LAUNCH_FROM: Record<ColorScheme, string> = {
  auto: "[&:not([data-glass-moving])_[aria-label=Auto]]:bg-white [&:not([data-glass-moving])_[aria-label=Auto]]:transition-none dark:[&:not([data-glass-moving])_[aria-label=Auto]]:bg-neutral-700",
  dark: "[&:not([data-glass-moving])_[aria-label=Dark]]:bg-white [&:not([data-glass-moving])_[aria-label=Dark]]:transition-none dark:[&:not([data-glass-moving])_[aria-label=Dark]]:bg-neutral-700",
  light:
    "[&:not([data-glass-moving])_[aria-label=Light]]:bg-white [&:not([data-glass-moving])_[aria-label=Light]]:transition-none dark:[&:not([data-glass-moving])_[aria-label=Light]]:bg-neutral-700",
};
/** How far a press moves up or down before it drags the lens, as the kit's sideways drag. */
const DRAG_THRESHOLD_PX = 4;
/** Longest wait for the lens; it jumps instead with reduced motion or off screen. */
const LAUNCH_TIMEOUT_MS = 250;

const SCHEME_OPTIONS = [
  { "aria-label": "Auto", label: "A", value: "auto" },
  {
    "aria-label": "Light",
    icon: <SunIcon weight="bold" />,
    label: null,
    value: "light",
  },
  {
    "aria-label": "Dark",
    icon: <MoonIcon weight="bold" />,
    label: null,
    value: "dark",
  },
] as const;

/** The option under a height on screen: the one whose band holds it, else the nearest. */
const optionAt = (tabs: HTMLElement, clientY: number): ColorScheme | null => {
  const items = [...tabs.querySelectorAll<HTMLElement>("[role=radio]")];
  let best: ColorScheme | null = null;
  let distance = Number.POSITIVE_INFINITY;
  for (const [index, item] of items.entries()) {
    const rect = item.getBoundingClientRect();
    const offset = Math.abs(clientY - (rect.top + rect.height / 2));
    const option = SCHEME_OPTIONS[index];
    if (option && offset < distance) {
      distance = offset;
      best = option.value;
    }
  }
  return best;
};

/**
 * Auto, light or dark as upright tabs. Light is the lit desk and dark is
 * Nocturne, and the lamp glides between them, so it shows only once the
 * lamp is running: never in browsers the lamp skips, nor where WebGPU finds
 * no adapter.
 */
const ColorSchemeControl = () => {
  const [scheme, setScheme] = useAtom(colorSchemeAtom);
  const [lightingMode, setLightingMode] = useAtom(lightingModeAtom);
  const isNight = lightingMode === "nocturne";
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const refocusRef = useRef<boolean>(false);
  const stopDragRef = useRef<(() => void) | null>(null);
  // Where a drag has carried the lens; chosen only when the press lets go.
  const [draft, setDraft] = useState<ColorScheme | null>(null);
  const shown = draft ?? scheme;

  // The lens reads its colours, and the selected label's, only while it is
  // at rest, and travels in the label colour it read before it set off. A
  // switch between day and night changes those colours as the selection
  // moves, so the lens landed on Dark in day's dark label (and the reverse)
  // until it handed back to the real one. So when the page turns, the tabs
  // start afresh on the option just left, reading night's (or day's)
  // colours, and the lens sets off from there a moment later.
  const [tabsNight, setTabsNight] = useState(isNight);
  const [lastShown, setLastShown] = useState(shown);
  const [heldValue, setHeldValue] = useState<ColorScheme | null>(null);
  const isTurning = isNight !== tabsNight;
  if (isTurning) {
    setTabsNight(isNight);
    setHeldValue(lastShown);
  }
  if (shown !== lastShown) {
    setLastShown(shown);
  }
  const displayed = (isTurning ? lastShown : heldValue) ?? shown;

  // The option a pressed selection is leaving, until the lens takes over.
  const [isPointerChoice, setPointerChoice] = useState(false);
  const [lastDisplayed, setLastDisplayed] = useState(displayed);
  const [launchFrom, setLaunchFrom] = useState<ColorScheme | null>(null);
  if (displayed !== lastDisplayed) {
    setLastDisplayed(displayed);
    setLaunchFrom(
      isPointerChoice &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? lastDisplayed
        : null
    );
  }

  useEffect(() => {
    const tabs =
      surfaceRef.current?.querySelector<HTMLElement>("[role=radiogroup]");
    if (launchFrom === null || !tabs) {
      return;
    }
    if ("glassMoving" in tabs.dataset) {
      setLaunchFrom(null);
      return;
    }
    const observer = new MutationObserver(() => {
      if ("glassMoving" in tabs.dataset) {
        setLaunchFrom(null);
      }
    });
    observer.observe(tabs, {
      attributeFilter: ["data-glass-moving"],
      attributes: true,
    });
    const timeout = window.setTimeout(
      () => setLaunchFrom(null),
      LAUNCH_TIMEOUT_MS
    );
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [launchFrom]);

  useEffect(() => {
    if (heldValue === null) {
      return;
    }
    // Two frames: the new lens has read its colours and seen it is on screen
    // (a lens not yet known to be visible jumps instead of travelling).
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setHeldValue(null));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [heldValue]);

  // Starting afresh drops the focused option; a key or press that chose the
  // scheme keeps focus on its choice.
  useLayoutEffect(() => {
    if (!refocusRef.current) {
      return;
    }
    refocusRef.current = false;
    const index = SCHEME_OPTIONS.findIndex((option) => option.value === scheme);
    surfaceRef.current
      ?.querySelectorAll<HTMLElement>("[role=radio]")
      [index]?.focus({ preventScroll: true });
  }, [scheme]);

  useEffect(() => () => stopDragRef.current?.(), []);

  const handleChange = useCallback(
    (next: ColorScheme) => {
      refocusRef.current =
        surfaceRef.current?.contains(document.activeElement) ?? false;
      setScheme(next);
      setLightingMode(resolveLightingMode(next));
    },
    [setLightingMode, setScheme]
  );

  const handleKeyDownCapture = useCallback(() => setPointerChoice(false), []);

  // The kit's lens drags only sideways. Upright, a press that slides up or
  // down carries the lens to each option it reaches, and letting go there
  // chooses it. A cancelled press leaves the choice as it was.
  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      setPointerChoice(true);
      const group = event.currentTarget;
      const isOnOption =
        event.target instanceof Element &&
        event.target.closest("[role=radio]") !== null;
      if (event.button !== 0 || !isOnOption) {
        return;
      }
      stopDragRef.current?.();
      const { clientY: startY, pointerId } = event;
      let carried: ColorScheme | null = null;
      let isDragging = false;
      const handleMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) {
          return;
        }
        // A click that wobbles a pixel is still a click: carried at once, the
        // lens set off in the old scheme and the page turning on release
        // started the tabs afresh at the destination, so it jumped there.
        if (
          !isDragging &&
          Math.abs(move.clientY - startY) < DRAG_THRESHOLD_PX
        ) {
          return;
        }
        isDragging = true;
        const next = optionAt(group, move.clientY);
        if (next && next !== carried) {
          carried = next;
          setDraft(next);
        }
      };
      const stop = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleCancel);
        stopDragRef.current = null;
        setDraft(null);
      };
      const handleUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) {
          return;
        }
        stop();
        if (carried) {
          handleChange(carried);
        }
      };
      const handleCancel = (cancel: PointerEvent) => {
        if (cancel.pointerId === pointerId) {
          stop();
        }
      };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleCancel);
      stopDragRef.current = stop;
    },
    [handleChange]
  );

  return (
    <GlassCard
      className={SCHEME_CARD}
      onPointerDown={handlePointerDown}
      optics={SCHEME_CARD_OPTICS}
    >
      <div
        className={SCHEME_SURFACE}
        // Arrow keys move the lens at once; only a press launches it.
        onKeyDownCapture={handleKeyDownCapture}
        ref={surfaceRef}
      >
        <GlassTabs
          aria-label="Color scheme"
          className={tw(
            SCHEME_TABS,
            launchFrom !== null && [LAUNCH_HIDE, LAUNCH_FROM[launchFrom]]
          )}
          key={tabsNight ? "night" : "day"}
          onValueChange={handleChange}
          options={SCHEME_OPTIONS}
          value={displayed}
        />
      </div>
    </GlassCard>
  );
};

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
  }, []);

  return (
    <div
      aria-label="Canvas controls"
      className={TOOLBAR}
      data-no-collapse
      ref={toolbarRef}
      role="toolbar"
    >
      {showLampToggle ? <LampDebugToggle /> : null}
      {isLit ? <ColorSchemeControl /> : null}
      {/* The playground sits at the foot of the column and opens upward. */}
      <GlassPopover from="top" onOpenChange={preloadPanel} tempo="quick">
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
          className="!w-[18.5rem] !p-3"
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
    </div>
  );
};
