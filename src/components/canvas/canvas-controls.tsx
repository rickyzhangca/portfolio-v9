import {
  LampIcon,
  MoonIcon,
  SlidersHorizontalIcon,
  SunIcon,
} from "@phosphor-icons/react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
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
import {
  followGlass,
  GlassLayer,
  type GlassOptics,
} from "@/components/liquid-glass/glass-layer";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import {
  GlassPopover,
  GlassPopoverContent,
  type GlassPopoverProps,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { resolveLightingMode } from "@/hooks/use-color-scheme";
import type { ColorScheme } from "@/lib/color-scheme";
import { isLocalDevHost } from "@/lib/dev-host";
import { tw } from "@/lib/utils";
import { setGlassNight } from "./playground-glass";
import { prepareTabularFigures, sweepPlayground } from "./playground-sweep";

const loadControlPanel = () =>
  import("./canvas-control-panel").then((module) => module.CanvasControlPanel);

/** 40px glass circles, grown to 44px touch targets on coarse pointers. */
const ICON_BUTTON =
  "canvas-control canvas-control-face canvas-control-button !h-10 !w-10 !px-0 pointer-coarse:!h-11 pointer-coarse:!w-11";
/**
 * The kit's tabs stood upright with square 32px items (36px on coarse
 * pointers). Their grey well stays: on the card's white glass it is what
 * sets off the white lens. At the kit's 16px the sun (its disc ringed by
 * thin rays) and the 13px "A" read smaller than the moon and the playground
 * icon beside them, so they are drawn at 17px and 15px. At night the well
 * is fainter (3% white, not 8%): the translucent selection has enough
 * contrast without making the whole control lighter than the button below.
 */
const SCHEME_TABS =
  "relative isolate inline-flex touch-none! flex-col items-center gap-1 rounded-full bg-black/[0.05] p-1 [--scheme-highlight:rgb(255_255_255/0.75)] dark:bg-white/[0.03] dark:[--scheme-highlight:rgb(105_105_105/0.62)]";
// The glass snapshots computed icon colours. A CSS colour transition here
// would bake its first (old theme) frame into the whole landing animation.
const SCHEME_OPTION =
  "relative inline-flex size-8 cursor-pointer select-none items-center justify-center rounded-full text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#3291ff] pointer-coarse:size-9";
const RESTING_PILL =
  "pointer-events-none absolute inset-0 rounded-full bg-(--scheme-highlight) shadow-[0_1px_3px_rgb(0_0_0/0.08),inset_0_0.5px_0_rgb(255_255_255/0.85)] dark:shadow-[0_1px_3px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.2)] [[data-glass-traveling]_&]:opacity-0";
const DRAG_GLASS: GlassOptics = {
  magnify: 0.12,
  refraction: 0.8,
};
const SCHEME_CARD =
  "canvas-control canvas-control-face inline-flex touch-none flex-col rounded-full border";
/**
 * What the lens reads as the page behind it: the nearest background, alpha
 * ignored. The page's own glides with the lamp for ~450ms and was still the
 * old scheme when the selection changed, so the pressed lens showed the
 * scheme just left. This near-invisible wash flips with `dark` at once.
 */
const SCHEME_SURFACE =
  "relative inline-flex rounded-full bg-white/[0.01] dark:bg-black/[0.01]";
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
  auto: "[&:not([data-glass-moving])_[aria-label=Auto]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Auto]]:transition-none",
  dark: "[&:not([data-glass-moving])_[aria-label=Dark]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Dark]]:transition-none",
  light:
    "[&:not([data-glass-moving])_[aria-label=Light]]:bg-(--scheme-highlight) [&:not([data-glass-moving])_[aria-label=Light]]:transition-none",
};
/** How far a press moves up or down before it drags the lens, as the kit's sideways drag. */
const DRAG_THRESHOLD_PX = 4;
/** Longest wait for the lens; it jumps instead with reduced motion or off screen. */
const LAUNCH_TIMEOUT_MS = 250;

const SCHEME_LABELS: Record<ColorScheme, string> = {
  auto: "Auto",
  dark: "Dark",
  light: "Light",
};

const SCHEME_OPTIONS = [
  { "aria-label": "Auto", label: "A", value: "auto" },
  {
    "aria-label": "Light",
    label: <SunIcon size={17} weight="bold" />,
    value: "light",
  },
  {
    "aria-label": "Dark",
    label: <MoonIcon size={16} weight="bold" />,
    value: "dark",
  },
] as const;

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
  const stopDragRef = useRef<(() => void) | null>(null);
  const dragLensRef = useRef<HTMLDivElement>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [isPointerChoice, setPointerChoice] = useState(false);

  // The lens reads its colours, and the selected label's, only while it is
  // at rest, and travels in the label colour it read before it set off. A
  // switch between day and night changes those colours as the selection
  // moves, so the lens landed on Dark in day's dark label (and the reverse)
  // until it handed back to the real one. So when the page turns, the tabs
  // start afresh on the option just left, reading night's (or day's)
  // colours, and the lens sets off from there a moment later.
  const [tabsNight, setTabsNight] = useState(isNight);
  const [lastShown, setLastShown] = useState(scheme);
  const [heldValue, setHeldValue] = useState<ColorScheme | null>(null);
  const isTurning = isNight !== tabsNight;
  if (isTurning) {
    setTabsNight(isNight);
    setHeldValue(isPointerChoice ? lastShown : null);
  }
  if (scheme !== lastShown) {
    setLastShown(scheme);
  }
  const displayed = (scrubbing ? null : heldValue) ?? scheme;

  // The option a pressed selection is leaving, until the lens takes over.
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

  useEffect(() => () => stopDragRef.current?.(), []);

  const handleChange = useCallback(
    (next: ColorScheme | null) => {
      if (next === null) {
        return;
      }
      // With the playground open, it turns in place behind a wave that opens
      // from the option pressed.
      sweepPlayground(
        () => {
          setScheme(next);
          setLightingMode(resolveLightingMode(next));
        },
        document.querySelector(
          `[aria-label="Color scheme"] [role="radio"][aria-label="${SCHEME_LABELS[next]}"]`
        )
      );
    },
    [setLightingMode, setScheme]
  );

  const handleKeyDownCapture = useCallback(() => {
    stopDragRef.current?.();
    setPointerChoice(false);
  }, []);

  // The kit owns taps. Once a press moves vertically, retire its horizontal
  // lens and carry one glass surface without changing the radio selection.
  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const radio =
        event.target instanceof Element &&
        event.target.closest<HTMLElement>("[role=radio]");
      const lens = dragLensRef.current;
      if (!(radio && lens) || event.button !== 0 || !event.isPrimary) {
        return;
      }
      stopDragRef.current?.();
      setPointerChoice(true);
      const track = event.currentTarget;
      const stops = [
        ...track.querySelectorAll<HTMLElement>("[role=radio]"),
      ].map((item, index) => {
        const rect = item.getBoundingClientRect();
        return {
          item,
          value: SCHEME_OPTIONS[index].value,
          y: rect.top + rect.height / 2,
        };
      });
      const origin = stops.find((option) => option.item === radio);
      const end = stops.at(-1);
      if (!(origin && end)) {
        return;
      }
      const { clientY: startY, pointerId } = event;
      const first = stops[0].y;
      const position = (clientY: number) =>
        Math.min(end.y, Math.max(first, origin.y + clientY - startY));
      const transform = (y: number) => `translateY(${y - first}px)`;
      let isDragging = false;
      let settle: Animation | undefined;
      const handleMove = (move: PointerEvent) => {
        if (
          move.pointerId !== pointerId ||
          (!isDragging && Math.abs(move.clientY - startY) < DRAG_THRESHOLD_PX)
        ) {
          return;
        }
        if (!isDragging) {
          isDragging = true;
          // The click following a drag must not activate the pressed radio.
          track.setPointerCapture(pointerId);
          setPointerChoice(false);
          setScrubbing(true);
        }
        lens.style.transform = transform(position(move.clientY));
        lens.dispatchEvent(new Event("glass-measure"));
      };
      const removeListeners = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleCancel);
        track.removeEventListener("lostpointercapture", handleLostCapture);
        window.removeEventListener("blur", stop);
      };
      const stop = () => {
        removeListeners();
        if (track.hasPointerCapture(pointerId)) {
          track.releasePointerCapture(pointerId);
        }
        settle?.cancel();
        stopDragRef.current = null;
        setScrubbing(false);
      };
      const handleUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) {
          return;
        }
        if (!isDragging) {
          stop();
          return;
        }
        removeListeners();
        const y = position(up.clientY);
        const dest = stops.reduce((a, b) =>
          Math.abs(a.y - y) <= Math.abs(b.y - y) ? a : b
        );
        handleChange(dest.value);
        dest.item.focus({ preventScroll: true });
        lens.style.transform = transform(dest.y);
        if (
          y === dest.y ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          stop();
        } else {
          settle = lens.animate(
            [{ transform: transform(y) }, { transform: transform(dest.y) }],
            { duration: 140, easing: "ease-out" }
          );
          followGlass(lens);
          settle.onfinish = stop;
        }
      };
      const handleCancel = (cancel: PointerEvent) => {
        if (cancel.pointerId === pointerId) {
          stop();
        }
      };
      const handleLostCapture = (lost: PointerEvent) => {
        if (lost.target === track) {
          handleCancel(lost);
        }
      };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleCancel);
      track.addEventListener("lostpointercapture", handleLostCapture);
      window.addEventListener("blur", stop);
      stopDragRef.current = stop;
    },
    [handleChange]
  );

  return (
    <div className={SCHEME_CARD}>
      <div
        className={SCHEME_SURFACE}
        data-scheme-surface=""
        onKeyDownCapture={handleKeyDownCapture}
        onPointerDown={handlePointerDown}
        ref={surfaceRef}
      >
        <SegmentedControl<ColorScheme>
          aria-label="Color scheme"
          className={tw(
            SCHEME_TABS,
            !scrubbing &&
              launchFrom !== null && [LAUNCH_HIDE, LAUNCH_FROM[launchFrom]]
          )}
          data-glass-host=""
          onValueChange={handleChange}
          orientation="vertical"
          value={scheme}
        >
          {scrubbing ? null : (
            <GlassLens key={tabsNight ? "night" : "day"} value={displayed} />
          )}
          {SCHEME_OPTIONS.map((option) => (
            <SegmentedControlItem
              aria-label={option["aria-label"]}
              className={tw(
                SCHEME_OPTION,
                displayed === option.value && !scrubbing
                  ? "[[data-glass-traveling]_&]:text-foreground1/50 text-neutral-900 dark:text-white dark:[[data-glass-traveling]_&]:text-neutral-400"
                  : "text-foreground1/50 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
              )}
              key={option.value}
              value={option.value}
            >
              {displayed === option.value && !scrubbing && (
                <span
                  aria-hidden
                  className={RESTING_PILL}
                  data-glass-highlight=""
                />
              )}
              <span className="relative z-20 flex">{option.label}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-1 top-1 z-30 aspect-square"
          hidden={!scrubbing}
        >
          <div
            className="absolute -inset-x-[6%] -inset-y-[17.5%] rounded-full border border-white/50 bg-white/25 shadow-sm dark:bg-neutral-700/40"
            data-glass-host=""
            ref={dragLensRef}
          >
            {scrubbing ? (
              <GlassLayer
                backdrop="[data-scheme-surface]"
                optics={DRAG_GLASS}
                slack={{ y: 100 }}
                swell={false}
                tint={0.12}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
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
