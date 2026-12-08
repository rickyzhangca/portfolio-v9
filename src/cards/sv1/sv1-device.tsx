import {
  type MotionValue,
  motion,
  useMotionValue,
  useTransform,
} from "framer-motion";
import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useRef,
  type WheelEvent,
} from "react";
import bodyImage from "@/assets/sv1/sv1-body.webp";
import bodyImage2x from "@/assets/sv1/sv1-body-2x.webp";
import moversImage from "@/assets/sv1/sv1-movers.webp";
import moversImage2x from "@/assets/sv1/sv1-movers-2x.webp";
import type { FunProjectItem } from "@/cards/registry";
import { getKelvinTint } from "@/lib/color-temperature";
import {
  getSliderValue,
  getSliderX,
  getSv1Kelvin,
  getSv1Magnification,
  SV1_BAKE_FRAME,
  SV1_BRIGHTNESS_TRACK,
  SV1_EJECT,
  SV1_FOCUS_KNOB,
  SV1_KNOB_RADIUS,
  SV1_KNOB_SWEEP,
  SV1_MODULE,
  SV1_RADIUS,
  SV1_SCREEN,
  SV1_SIZE,
  SV1_TEMPERATURE_TRACK,
  SV1_THUMB_INSET,
  SV1_THUMB_RADIUS,
  SV1_ZOOM_KNOB,
  type Sv1Knob,
  type Sv1Settings,
  type Sv1Track,
} from "@/lib/sv1";
import { tw } from "@/lib/utils";

/** The bakes dim with the room at night, as ID-9's do. */
export const SV1_NIGHT_FILTER =
  "brightness(calc(1 - 0.6 * var(--night-surface, 0))) saturate(calc(1 - 0.2 * var(--night-surface, 0)))";

/** Where each mover lies in the bake (`tools/blender/sv1-bake.py`). */
const BAKED_BEAD = {
  brightness: {
    x: SV1_BRIGHTNESS_TRACK.x1 - SV1_THUMB_INSET,
    y: SV1_BRIGHTNESS_TRACK.y,
  },
  temperature: {
    x: (SV1_TEMPERATURE_TRACK.x0 + SV1_TEMPERATURE_TRACK.x1) / 2,
    y: SV1_TEMPERATURE_TRACK.y,
  },
} as const;
const BEAD_SLICE = SV1_THUMB_RADIUS + 2.2;
const KNOB_SLICE = SV1_KNOB_RADIUS + 1.6;
/**
 * The knobs stand SV1_KNOB_HEIGHT proud: a contact shadow and a short cast
 * one, the desk's light direction scaled to their height, so they read as
 * something to pinch from straight above.
 */
const KNOB_SHADOW =
  "drop-shadow(0 0.35px 0.5px rgba(0,0,0,0.4)) drop-shadow(-0.75px 2.2px 2px rgba(0,0,0,0.26))";
const EJECT_SLICE = {
  height: 6,
  width: SV1_EJECT.width + 4,
  x: SV1_EJECT.x - 2,
  y: -SV1_EJECT.depth - 1.5,
} as const;
/** Colour temperature the screen's picture is designed at: the slider's middle. */
const NEUTRAL_KELVIN = getSv1Kelvin(0.5);
/** Defocus blur at either end of the focus knob, in desk px. */
const MAX_DEFOCUS = 2.4;

export type Sv1Power = "off" | "on";

const pickImage = (hiRes: boolean, low: string, high: string) =>
  hiRes ? high : low;

interface SliceProps {
  hiRes: boolean;
  rect: { height: number; width: number; x: number; y: number };
  /** Where the slice's content was baked, if not where it is drawn. */
  from?: { x: number; y: number };
  className?: string;
  style?: CSSProperties;
}

/** A piece of the movers bake, drawn at `rect` (desk px). */
const MoverSlice = ({ className, from, hiRes, rect, style }: SliceProps) => {
  const source = from ?? rect;
  return (
    <div
      aria-hidden="true"
      className={tw("pointer-events-none absolute", className)}
      style={{
        backgroundImage: `url(${pickImage(hiRes, moversImage2x, moversImage)})`,
        backgroundPosition: `${SV1_BAKE_FRAME.x - source.x}px ${SV1_BAKE_FRAME.y - source.y}px`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${SV1_BAKE_FRAME.width}px ${SV1_BAKE_FRAME.height}px`,
        filter: SV1_NIGHT_FILTER,
        height: rect.height,
        left: rect.x,
        top: rect.y,
        width: rect.width,
        ...style,
      }}
    />
  );
};

const beadRect = (x: number, y: number) => ({
  height: BEAD_SLICE * 2,
  width: BEAD_SLICE * 2,
  x: x - BEAD_SLICE,
  y: y - BEAD_SLICE,
});

const knobRect = (knob: Sv1Knob) => ({
  height: KNOB_SLICE * 2,
  width: KNOB_SLICE * 2,
  x: knob.cx - KNOB_SLICE,
  y: knob.cy - KNOB_SLICE,
});

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** The pointer's angle around an element's centre, in degrees. */
const pointerAngle = (element: HTMLElement, x: number, y: number) => {
  const rect = element.getBoundingClientRect();
  return (
    (Math.atan2(
      y - (rect.top + rect.height / 2),
      x - (rect.left + rect.width / 2)
    ) *
      180) /
    Math.PI
  );
};

// --- Controls ---------------------------------------------------------------

interface SliderProps {
  bead: { x: number; y: number };
  hiRes: boolean;
  interactive: boolean;
  label: string;
  onChange?: (value: number) => void;
  track: Sv1Track;
  value: number;
  valueText: string;
}

/** A bead riding its track; drag along it, or use the arrow keys. */
const Slider = ({
  bead,
  hiRes,
  interactive,
  label,
  onChange,
  track,
  value,
  valueText,
}: SliderProps) => {
  const hitRef = useRef<HTMLDivElement>(null);
  const x = getSliderX(track, value);

  const setFromPointer = useCallback(
    (clientX: number) => {
      const hit = hitRef.current;
      if (!(hit && onChange)) {
        return;
      }
      const rect = hit.getBoundingClientRect();
      const local =
        track.x0 -
        2 +
        ((clientX - rect.left) / rect.width) * (track.x1 - track.x0 + 4);
      onChange(getSliderValue(track, local));
    },
    [onChange, track]
  );

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      setFromPointer(event.clientX);
    },
    [setFromPointer]
  );
  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        setFromPointer(event.clientX);
      }
    },
    [setFromPointer]
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 0.1 : 0.02;
      const next = {
        ArrowDown: value - step,
        ArrowLeft: value - step,
        ArrowRight: value + step,
        ArrowUp: value + step,
        End: 1,
        Home: 0,
      }[event.key];
      if (next === undefined) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onChange?.(clamp(next, 0, 1));
    },
    [onChange, value]
  );

  return (
    <>
      <MoverSlice
        from={beadRect(bead.x, bead.y)}
        hiRes={hiRes}
        rect={beadRect(x, track.y)}
      />
      {interactive ? (
        <div
          aria-label={label}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(value * 100)}
          aria-valuetext={valueText}
          className="no-drag absolute cursor-ew-resize touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a1f]/70"
          data-sv1-control
          onKeyDown={handleKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          ref={hitRef}
          role="slider"
          style={{
            height: 8,
            left: track.x0 - 2,
            top: track.y - 4,
            width: track.x1 - track.x0 + 4,
          }}
          tabIndex={0}
        />
      ) : null}
    </>
  );
};

interface KnobProps {
  hiRes: boolean;
  interactive: boolean;
  knob: Sv1Knob;
  label: string;
  max: number;
  min: number;
  onChange?: (value: number) => void;
  value: number;
  valueText: string;
}

/**
 * A knurled pinch knob: drag around it, scroll over it, or use the arrow
 * keys. It carries no position mark; what it does shows on the screen.
 */
const Knob = ({
  hiRes,
  interactive,
  knob,
  label,
  max,
  min,
  onChange,
  value,
  valueText,
}: KnobProps) => {
  const dragRef = useRef<{ angle: number; value: number } | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const range = max - min;

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        angle: pointerAngle(event.currentTarget, event.clientX, event.clientY),
        value: valueRef.current,
      };
    },
    []
  );
  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!(drag && event.currentTarget.hasPointerCapture(event.pointerId))) {
        return;
      }
      const now = pointerAngle(
        event.currentTarget,
        event.clientX,
        event.clientY
      );
      let delta = now - drag.angle;
      // Unwrap across ±180°.
      if (delta > 180) {
        delta -= 360;
      } else if (delta < -180) {
        delta += 360;
      }
      drag.angle = now;
      drag.value = clamp(
        drag.value + (delta / SV1_KNOB_SWEEP) * range,
        min,
        max
      );
      onChange?.(drag.value);
    },
    [max, min, onChange, range]
  );
  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);
  const handleWheel = useCallback(
    (event: WheelEvent<HTMLDivElement>) => {
      event.stopPropagation();
      const delta = event.deltaY + event.deltaX;
      onChange?.(clamp(valueRef.current - (delta / 900) * range, min, max));
    },
    [max, min, onChange, range]
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const step = range * (event.shiftKey ? 0.1 : 0.025);
      const next = {
        ArrowDown: value - step,
        ArrowLeft: value - step,
        ArrowRight: value + step,
        ArrowUp: value + step,
        End: max,
        Home: min,
      }[event.key];
      if (next === undefined) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onChange?.(clamp(next, min, max));
    },
    [max, min, onChange, range, value]
  );

  return (
    <>
      <MoverSlice
        hiRes={hiRes}
        rect={knobRect(knob)}
        style={{ filter: `${SV1_NIGHT_FILTER} ${KNOB_SHADOW}` }}
      />
      {interactive ? (
        <div
          aria-label={label}
          aria-valuemax={max}
          aria-valuemin={min}
          aria-valuenow={Math.round(value * 100) / 100}
          aria-valuetext={valueText}
          className="no-drag absolute cursor-grab touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a1f]/70 active:cursor-grabbing"
          data-sv1-control
          onKeyDown={handleKeyDown}
          onLostPointerCapture={handlePointerUp}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          role="slider"
          style={{
            height: SV1_KNOB_RADIUS * 2,
            left: knob.cx - SV1_KNOB_RADIUS,
            top: knob.cy - SV1_KNOB_RADIUS,
            width: SV1_KNOB_RADIUS * 2,
          }}
          tabIndex={0}
        />
      ) : null}
    </>
  );
};

/** The backlight's colour for a colour temperature setting, as CSS. */
export const getBacklightTint = (temperature: number) => {
  const [red, green, blue] = getKelvinTint(
    getSv1Kelvin(temperature),
    NEUTRAL_KELVIN
  );
  return `rgb(${Math.round(red * 255)} ${Math.round(green * 255)} ${Math.round(blue * 255)})`;
};

// --- Screen -------------------------------------------------------------------

interface ScreenProps {
  image?: FunProjectItem["image"];
  /** 0 out of the viewer .. 1 fully in, behind the display. */
  insert?: MotionValue<number>;
  /** Where a zoomed picture is looked at, 0..1 across and down. */
  pan?: { x: number; y: number };
  power: Sv1Power;
  /** How the backlight dies away: quickly, or slowly into standby. */
  powerFade?: "fast" | "slow";
  settings: Sv1Settings;
  title?: string;
  children?: ReactNode;
}

const FADE_OUT = {
  fast: "300ms cubic-bezier(0.4, 0, 1, 1)",
  slow: "1800ms cubic-bezier(0.4, 0, 0.6, 1)",
} as const;

/**
 * The display, under SV-1's glass panel: the bake's black glass while off; on, a backlight (warm in the
 * middle, as a lamp behind a diffuser) shining through the inserted slide,
 * whose picture slides in with the mount, ~3.6 times as fast (the 35 mm frame
 * is magnified to the screen).
 */
const Screen = memo(
  ({
    children,
    image,
    insert,
    pan,
    power,
    powerFade = "fast",
    settings,
    title,
  }: ScreenProps) => {
    const tint = getBacklightTint(settings.temperature);
    const isOn = power === "on";
    const light = 0.28 + settings.brightness * 0.86;
    const defocus = Math.abs(settings.focus) * MAX_DEFOCUS;
    const magnification = getSv1Magnification(settings.zoom);
    // Zoomed in, the picture can be looked around; at 1x it is centred.
    const reach = (magnification - 1) / 2;
    const panX = ((pan?.x ?? 0.5) - 0.5) * -2 * reach * 100;
    const panY = ((pan?.y ?? 0.5) - 0.5) * -2 * reach * 100;
    const fade = isOn
      ? "520ms cubic-bezier(0.2, 0.7, 0.2, 1)"
      : FADE_OUT[powerFade];
    const outside = useMotionValue(0);
    const pictureX = useTransform(
      insert ?? outside,
      (value) => `${(value - 1) * 112}%`
    );

    return (
      <div
        className="absolute overflow-hidden"
        data-sv1-power={power}
        data-sv1-screen=""
        style={{
          borderRadius: SV1_SCREEN.radius,
          height: SV1_SCREEN.height,
          left: SV1_SCREEN.x,
          top: SV1_SCREEN.y,
          width: SV1_SCREEN.width,
        }}
      >
        {/* Backlight: a diffuser lit from behind, brightest in the middle.
            Held a pixel inside the clip: at the clip's anti-aliased edge it
            otherwise bled through the mount as a warm hairline. */}
        <div
          aria-hidden="true"
          className="absolute inset-px"
          style={{
            background: `radial-gradient(118% 112% at 50% 50%, color-mix(in srgb, ${tint} 62%, #ffd9a0) 0%, color-mix(in srgb, ${tint} 45%, #f0a95c) 34%, color-mix(in srgb, ${tint} 25%, #9a5726) 72%, #2b170c 100%)`,
            opacity: isOn ? light * 0.78 : 0,
            transition: `opacity ${fade}`,
          }}
        />
        {image ? (
          // The mount is opaque: as it slides in it shades the diffuser,
          // leaving the light only through its film.
          <motion.div
            className="absolute -inset-px bg-[#1e2023]"
            style={{ x: pictureX }}
          >
            <div className="absolute inset-y-0 right-full w-full bg-[#1e2023]" />
            <div
              className="absolute inset-[4px] overflow-hidden rounded-[1px] bg-black"
              style={{
                filter: `brightness(${isOn ? light : 0.12}) blur(${defocus}px)`,
                transition: `filter ${fade}`,
              }}
            >
              <img
                alt={title ?? ""}
                className="absolute inset-0 h-full w-full max-w-none object-contain transition-transform duration-200 ease-out"
                decoding="async"
                draggable={false}
                height={image.height}
                src={image.src}
                style={{
                  transform: `translate(${panX / magnification}%, ${panY / magnification}%) scale(${magnification})`,
                }}
                width={image.width}
              />
              {/* The backlight's colour, through the film. */}
              <div
                aria-hidden="true"
                className="absolute inset-0 mix-blend-multiply"
                style={{ background: tint }}
              />
            </div>
          </motion.div>
        ) : null}
        {children}
      </div>
    );
  }
);
Screen.displayName = "Screen";

// --- Device -------------------------------------------------------------------

interface Sv1DeviceProps {
  /** Draws the 6x bakes (for the lifted viewer, scaled up). */
  hiRes?: boolean;
  image?: FunProjectItem["image"];
  insert?: MotionValue<number>;
  /** Controls answer the pointer and keyboard. */
  interactive?: boolean;
  onEject?: () => void;
  onSettingsChange?: (settings: Sv1Settings) => void;
  pan?: { x: number; y: number };
  power: Sv1Power;
  powerFade?: "fast" | "slow";
  settings: Sv1Settings;
  title?: string;
  /** Drawn on the screen, under the cover glass. */
  screenContent?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * SV-1 in 90° plan view, SV1_SIZE in desk px from its top left: the baked
 * body, the live display, and the movers (slider beads, knob rings, eject
 * tab) cut from their own bake where the controls put them.
 */
export const Sv1Device = ({
  className,
  hiRes = false,
  image,
  insert,
  interactive = false,
  onEject,
  onSettingsChange,
  pan,
  power,
  powerFade,
  screenContent,
  settings,
  style,
  title,
}: Sv1DeviceProps) => {
  const ejectRef = useRef<HTMLButtonElement>(null);
  const change = useCallback(
    (key: keyof Sv1Settings) => (value: number) =>
      onSettingsChange?.({ ...settings, [key]: value }),
    [onSettingsChange, settings]
  );

  const handleEjectDown = useCallback(() => {
    ejectRef.current?.setAttribute("data-pressed", "");
  }, []);
  const handleEjectUp = useCallback(() => {
    ejectRef.current?.removeAttribute("data-pressed");
  }, []);

  return (
    <div
      className={tw("relative", className)}
      data-sv1=""
      style={{ height: SV1_SIZE.height, width: SV1_SIZE.width, ...style }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ borderRadius: SV1_RADIUS }}
      />
      <img
        alt=""
        className="pointer-events-none absolute max-w-none select-none"
        decoding="async"
        draggable={false}
        height={SV1_BAKE_FRAME.height}
        sizes={hiRes ? undefined : `${SV1_BAKE_FRAME.width}px`}
        src={hiRes ? bodyImage : bodyImage2x}
        srcSet={
          hiRes
            ? undefined
            : `${bodyImage2x} ${SV1_BAKE_FRAME.width * 3}w, ${bodyImage} ${SV1_BAKE_FRAME.width * 6}w`
        }
        style={{
          filter: SV1_NIGHT_FILTER,
          left: SV1_BAKE_FRAME.x,
          top: SV1_BAKE_FRAME.y,
        }}
        width={SV1_BAKE_FRAME.width}
      />
      <Screen
        image={image}
        insert={insert}
        pan={pan}
        power={power}
        powerFade={powerFade}
        settings={settings}
        title={title}
      >
        {screenContent}
      </Screen>
      {/*
        The laminated glass lies over the display too: the same faint sheen
        across the whole panel, so a lit picture sits under it, not on it.
      */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{
          background:
            "linear-gradient(152deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.02) 32%, rgba(255,255,255,0) 50%)",
          borderRadius: SV1_RADIUS,
          height: SV1_MODULE.height,
          left: SV1_MODULE.x,
          top: SV1_MODULE.y,
          width: SV1_MODULE.width,
        }}
      />

      <Slider
        bead={BAKED_BEAD.brightness}
        hiRes={hiRes}
        interactive={interactive}
        label="Brightness"
        onChange={change("brightness")}
        track={SV1_BRIGHTNESS_TRACK}
        value={settings.brightness}
        valueText={percent(settings.brightness)}
      />
      <Slider
        bead={BAKED_BEAD.temperature}
        hiRes={hiRes}
        interactive={interactive}
        label="Colour temperature"
        onChange={change("temperature")}
        track={SV1_TEMPERATURE_TRACK}
        value={settings.temperature}
        valueText={`${getSv1Kelvin(settings.temperature)}K`}
      />
      <Knob
        hiRes={hiRes}
        interactive={interactive}
        knob={SV1_ZOOM_KNOB}
        label="Zoom"
        max={1}
        min={0}
        onChange={change("zoom")}
        value={settings.zoom}
        valueText={`${getSv1Magnification(settings.zoom).toFixed(1)}x`}
      />
      <Knob
        hiRes={hiRes}
        interactive={interactive}
        knob={SV1_FOCUS_KNOB}
        label="Focus"
        max={1}
        min={-1}
        onChange={change("focus")}
        value={settings.focus}
        valueText={
          settings.focus === 0 ? "Sharp" : `${Math.round(settings.focus * 100)}`
        }
      />

      {/* The eject tab: proud of the top edge, it sinks when pressed. */}
      {interactive ? (
        <button
          aria-label="Eject slide"
          className="group no-drag absolute cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a1f]/70"
          data-sv1-control
          data-sv1-eject=""
          onClick={onEject}
          onPointerCancel={handleEjectUp}
          onPointerDown={handleEjectDown}
          onPointerLeave={handleEjectUp}
          onPointerUp={handleEjectUp}
          ref={ejectRef}
          style={{
            height: EJECT_SLICE.height + 6,
            left: EJECT_SLICE.x,
            top: EJECT_SLICE.y - 3,
            width: EJECT_SLICE.width,
          }}
          type="button"
        >
          <MoverSlice
            className="transition-transform duration-100 ease-out group-data-[pressed]:translate-y-[1px]"
            from={EJECT_SLICE}
            hiRes={hiRes}
            rect={{ ...EJECT_SLICE, x: 0, y: 3 }}
          />
        </button>
      ) : (
        <MoverSlice hiRes={hiRes} rect={EJECT_SLICE} />
      )}
    </div>
  );
};
