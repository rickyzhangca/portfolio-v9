import { useAtom } from "jotai";
import { useCallback, useLayoutEffect, useRef } from "react";
import { lampConfigAtom, lightingModeAtom } from "@/context/atoms";
import {
  DEFAULT_LAMP_CONFIG,
  getNocturneHorizonAnchor,
  LAMP_FOLLOW_RATE,
  type LampConfig,
  type LightingMode,
} from "@/lib/lamp-config";
import {
  contactBoxShadow,
  lampShadowFilter,
  projectLampShadow,
} from "@/lib/lamp-shadow";
import { getRoomGradient } from "@/lib/room-gradient";
import { tw } from "@/lib/utils";
import { Slider } from "../ui/slider";
import { CanvasControlResetButton } from "./canvas-control-reset-button";

/**
 * The preview is a small desk, so lengths are scaled down to keep each
 * setting visible: the pool shrinks with the desk, and the lamp hangs
 * proportionally lower over cards standing proportionally higher, which
 * keeps the real shadows' proportions at a size that reads.
 */
const PREVIEW_WIDTH = 240;
const PREVIEW_HEIGHT = 192;
const PREVIEW_POOL_SCALE = 0.12;
const PREVIEW_HEIGHT_SCALE = 0.25;
const PREVIEW_CARD_LIFT = 24;
const PREVIEW_CARDS = [
  { height: 34, tint: "16 185 129", width: 48, x: 22, y: 116 },
  { height: 34, tint: "86 164 196", width: 48, x: 150, y: 24 },
  { height: 34, tint: "235 158 84", width: 48, x: 166, y: 128 },
] as const;
/** Without a pointer over it, the lamp circles the desk. */
const ORBIT = { period: 7000, radiusX: 64, radiusY: 40, x: 120, y: 96 };
const IDENTITY = { a: 1, b: 0, c: 0, d: 1 };

const LAMP_SETTINGS = ["heightPx", "poolRadiusPx", "roomDim"] as const;
const NOCTURNE_SETTINGS = [
  "nocturneAngleDeg",
  "nocturneElevationPx",
  "nocturneGlow",
] as const;

const orbitAt = (time: number) => {
  const angle = (time / ORBIT.period) * Math.PI * 2;
  return {
    x: ORBIT.x + Math.cos(angle) * ORBIT.radiusX,
    y: ORBIT.y + Math.sin(angle) * ORBIT.radiusY,
  };
};

type LampSetting = keyof LampConfig;

interface LightSliderProps {
  format: (value: number) => string;
  label: string;
  max: number;
  min: number;
  onChange: (setting: LampSetting, value: number) => void;
  setting: LampSetting;
  step: number;
  value: number;
}

const LightSlider = ({
  format,
  label,
  max,
  min,
  onChange,
  setting,
  step,
  value,
}: LightSliderProps) => {
  const handleChange = useCallback(
    (next: number | readonly number[]) =>
      onChange(setting, (Array.isArray(next) ? next[0] : next) ?? min),
    [min, onChange, setting]
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-sm">{label}</span>
        <span className="text-foreground2 text-sm font-medium">
          {format(value)}
        </span>
      </div>
      <Slider
        aria-label={label}
        max={max}
        min={min}
        onValueChange={handleChange}
        step={step}
        value={value}
      />
    </div>
  );
};

const formatPx = (value: number) => `${value}px`;
const formatDeg = (value: number) => `${Math.round(value)}°`;
const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * A small desk under the active studio rig:
 * - In Desk Lamp mode, mirrors the orbiting/pointer-following pool and shadows.
 * - In Nocturne mode, renders the velvety obsidian desk, a sleek translucent
 *   studio horizon rim glow along the frame edge, and crisp miniature cards
 *   catching directional single-sided rim highlights and long dark shadows.
 */
const LightPreview = ({
  config,
  mode,
}: {
  config: LampConfig;
  mode: LightingMode;
}) => {
  const configRef = useRef(config);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<HTMLDivElement | null>(null);
  const lampRef = useRef<HTMLDivElement | null>(null);
  const isNocturne = mode === "nocturne";

  useLayoutEffect(() => {
    configRef.current = config;
  }, [config]);

  useLayoutEffect(() => {
    if (!isNocturne) {
      return;
    }
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const cards = root.querySelectorAll<HTMLElement>("[data-preview-card]");
    const { nocturneAngleDeg, nocturneElevationPx, nocturneGlow } = config;
    const anchor = getNocturneHorizonAnchor(
      nocturneAngleDeg,
      PREVIEW_WIDTH,
      PREVIEW_HEIGHT
    );
    const rad = (nocturneAngleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const halfW = PREVIEW_WIDTH * 0.5;
    const halfH = PREVIEW_HEIGHT * 0.5;
    const tx =
      Math.abs(cosA) > 1e-4 ? halfW / Math.abs(cosA) : Number.POSITIVE_INFINITY;
    const ty =
      Math.abs(sinA) > 1e-4 ? halfH / Math.abs(sinA) : Number.POSITIVE_INFINITY;
    const edgeT = Math.min(tx, ty);
    const edgeX = halfW + cosA * edgeT;
    const edgeY = halfH + sinA * edgeT;
    const clampedGlow = Math.min(Math.max(nocturneGlow, 0), 2);
    const flareAlpha = (0.14 + 0.14 * clampedGlow).toFixed(3);
    const sheenAlpha = (0.08 + 0.08 * clampedGlow).toFixed(3);
    const midAlpha = (0.03 + 0.03 * clampedGlow).toFixed(3);
    const grazeAlpha = (0.05 + 0.045 * clampedGlow).toFixed(3);
    const grazeDeg = (nocturneAngleDeg + 270).toFixed(1);
    if (roomRef.current) {
      roomRef.current.style.background = [
        `radial-gradient(ellipse 140px 104px at ${edgeX.toFixed(1)}px ${edgeY.toFixed(1)}px, rgba(196, 220, 255, ${flareAlpha}) 0%, rgba(114, 152, 206, ${sheenAlpha}) 32%, rgba(40, 56, 82, ${midAlpha}) 64%, transparent 100%)`,
        `linear-gradient(${grazeDeg}deg, rgba(154, 186, 232, ${grazeAlpha}) 0%, rgba(18, 24, 34, 0.22) 36%, #07090d 84%)`,
      ].join(", ");
    }
    if (lampRef.current) {
      const barRotation = nocturneAngleDeg + 90;
      lampRef.current.style.transform = `translate(${edgeX.toFixed(1)}px, ${edgeY.toFixed(1)}px) rotate(${barRotation.toFixed(1)}deg)`;
      lampRef.current.style.opacity = (0.4 + 0.28 * clampedGlow).toFixed(3);
    }
    for (const [index, card] of PREVIEW_CARDS.entries()) {
      const element = cards[index];
      if (!element) {
        continue;
      }
      const cx = card.x + card.width / 2;
      const cy = card.y + card.height / 2;
      const shadow = projectLampShadow({
        center: { x: cx, y: cy },
        lamp: anchor,
        lampHeight: nocturneElevationPx * PREVIEW_HEIGHT_SCALE,
        lift: PREVIEW_CARD_LIFT,
        linear: IDENTITY,
        nocturne: 1,
      });
      const awayX = cx - anchor.x;
      const awayY = cy - anchor.y;
      const dist = Math.hypot(awayX, awayY) || 1;
      const dirX = awayX / dist;
      const dirY = awayY / dist;
      // Positive CSS inset offsets illuminate the edge facing the horizon light.
      const rimX = (dirX * 1.25).toFixed(2);
      const rimY = (dirY * 1.25).toFixed(2);
      const innerX = (dirX * 4).toFixed(1);
      const innerY = (dirY * 4).toFixed(1);
      const rimAlpha = (0.34 + 0.24 * clampedGlow).toFixed(3);
      const innerAlpha = (0.12 + 0.1 * clampedGlow).toFixed(3);
      element.style.filter = shadow ? lampShadowFilter(shadow) : "none";
      element.style.boxShadow = [
        shadow ? contactBoxShadow(shadow) : "",
        `inset ${rimX}px ${rimY}px 0 0 rgba(232, 242, 255, ${rimAlpha})`,
        `inset ${innerX}px ${innerY}px 7px -2px rgb(${card.tint} / ${innerAlpha})`,
      ]
        .filter(Boolean)
        .join(", ");
    }
  }, [config, isNocturne]);

  useLayoutEffect(() => {
    if (isNocturne) {
      return;
    }
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const cards = root.querySelectorAll<HTMLElement>("[data-preview-card]");
    const isReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const lamp = orbitAt(0);
    let pointer: { x: number; y: number } | null = null;
    let lastTime = 0;
    let frame = 0;

    const paint = () => {
      const { heightPx, poolRadiusPx, roomDim } = configRef.current;
      if (roomRef.current) {
        roomRef.current.style.background = getRoomGradient(
          { poolRadiusPx: poolRadiusPx * PREVIEW_POOL_SCALE, roomDim },
          `${lamp.x.toFixed(1)}px ${lamp.y.toFixed(1)}px`
        );
      }
      if (lampRef.current) {
        lampRef.current.style.transform = `translate(${lamp.x.toFixed(1)}px, ${lamp.y.toFixed(1)}px)`;
        lampRef.current.style.opacity = "";
      }
      for (const [index, card] of PREVIEW_CARDS.entries()) {
        const element = cards[index];
        if (!element) {
          continue;
        }
        const shadow = projectLampShadow({
          center: { x: card.x + card.width / 2, y: card.y + card.height / 2 },
          lamp,
          lampHeight: heightPx * PREVIEW_HEIGHT_SCALE,
          lift: PREVIEW_CARD_LIFT,
          linear: IDENTITY,
        });
        element.style.filter = shadow ? lampShadowFilter(shadow) : "none";
        element.style.boxShadow = shadow ? contactBoxShadow(shadow) : "";
      }
    };

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const elapsed = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
      lastTime = time;
      const goal = pointer ?? (isReduced ? lamp : orbitAt(time));
      const follow = 1 - Math.exp(-elapsed * LAMP_FOLLOW_RATE);
      lamp.x += (goal.x - lamp.x) * follow;
      lamp.y += (goal.y - lamp.y) * follow;
      paint();
    };

    const handleMove = (event: PointerEvent) => {
      const bounds = root.getBoundingClientRect();
      pointer = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      };
    };
    const handleLeave = () => {
      pointer = null;
    };

    paint();
    frame = requestAnimationFrame(tick);
    root.addEventListener("pointermove", handleMove);
    root.addEventListener("pointerleave", handleLeave);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("pointermove", handleMove);
      root.removeEventListener("pointerleave", handleLeave);
    };
  }, [isNocturne]);

  return (
    <div
      className={tw(
        "relative h-48 w-60 overflow-hidden",
        isNocturne ? "bg-[#07090d]" : "bg-background3"
      )}
      data-testid="light-preview"
      ref={rootRef}
    >
      <div className="absolute inset-0" ref={roomRef} />
      {PREVIEW_CARDS.map((card) => (
        <div
          className={tw(
            "absolute outline",
            isNocturne
              ? "rounded-[2px] bg-[#141922] outline-white/10"
              : "bg-background2 outline-border rounded-md"
          )}
          data-preview-card
          key={`${card.x} ${card.y}`}
          style={{
            height: card.height,
            left: card.x,
            top: card.y,
            width: card.width,
          }}
        />
      ))}
      <div
        className={tw(
          "pointer-events-none absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2",
          isNocturne
            ? "flex h-8 w-36 items-center justify-center"
            : "bg-background3 outline-accent size-6 rounded-full outline"
        )}
        ref={lampRef}
      >
        {isNocturne ? (
          <>
            <div className="absolute inset-0 rounded-full bg-linear-to-r from-transparent via-[#bcd8ff]/45 to-transparent blur-md" />
            <div className="h-px w-24 bg-linear-to-r from-transparent via-[#eef5ff]/70 to-transparent" />
          </>
        ) : (
          <div className="bg-accent size-full rounded-full opacity-60" />
        )}
      </div>
    </div>
  );
};

/** The playground's Light tab: mode switcher + Desk Lamp / Nocturne rig settings. */
export const CanvasControlLightPanel = () => {
  const [config, setConfig] = useAtom(lampConfigAtom);
  const [lightingMode, setLightingMode] = useAtom(lightingModeAtom);
  const isNocturne = lightingMode === "nocturne";

  const selectLamp = useCallback(
    () => setLightingMode("lamp"),
    [setLightingMode]
  );
  const selectNocturne = useCallback(
    () => setLightingMode("nocturne"),
    [setLightingMode]
  );

  const handleChange = useCallback(
    (setting: LampSetting, value: number) =>
      setConfig((current) => ({ ...current, [setting]: value })),
    [setConfig]
  );

  const activeSettings = isNocturne ? NOCTURNE_SETTINGS : LAMP_SETTINGS;
  const handleReset = useCallback(() => {
    setConfig((current) => {
      const next = { ...current };
      for (const setting of activeSettings) {
        next[setting] = DEFAULT_LAMP_CONFIG[setting];
      }
      return next;
    });
  }, [activeSettings, setConfig]);

  const isModified = activeSettings.some(
    (setting) => config[setting] !== DEFAULT_LAMP_CONFIG[setting]
  );

  return (
    <>
      <div className="px-4 pt-2 pb-3">
        {/* biome-ignore lint/a11y/useSemanticElements: segmented mode switcher styled as a pill group */}
        <div
          aria-label="Lighting mode"
          className="bg-background2 grid grid-cols-2 gap-0.5 rounded-lg p-0.5"
          role="group"
        >
          <button
            aria-pressed={!isNocturne}
            className={tw(
              "cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              isNocturne
                ? "text-foreground2 hover:text-foreground1"
                : "bg-background3 text-foreground1 shadow-xs"
            )}
            onClick={selectLamp}
            type="button"
          >
            Desk Lamp
          </button>
          <button
            aria-pressed={isNocturne}
            className={tw(
              "cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              isNocturne
                ? "bg-background3 text-foreground1 shadow-xs"
                : "text-foreground2 hover:text-foreground1"
            )}
            onClick={selectNocturne}
            type="button"
          >
            Nocturne
          </button>
        </div>
      </div>

      <LightPreview config={config} mode={lightingMode} />

      <div className="flex flex-col gap-4 px-4 pt-4 pb-5">
        {isNocturne ? (
          <>
            <LightSlider
              format={formatDeg}
              label="Light angle"
              max={360}
              min={0}
              onChange={handleChange}
              setting="nocturneAngleDeg"
              step={5}
              value={config.nocturneAngleDeg}
            />
            <LightSlider
              format={formatPx}
              label="Grazing height"
              max={180}
              min={36}
              onChange={handleChange}
              setting="nocturneElevationPx"
              step={6}
              value={config.nocturneElevationPx}
            />
            <LightSlider
              format={formatPercent}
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
            <LightSlider
              format={formatPx}
              label="Height"
              max={480}
              min={120}
              onChange={handleChange}
              setting="heightPx"
              step={20}
              value={config.heightPx}
            />
            <LightSlider
              format={formatPx}
              label="Pool size"
              max={1600}
              min={400}
              onChange={handleChange}
              setting="poolRadiusPx"
              step={50}
              value={config.poolRadiusPx}
            />
            <LightSlider
              format={formatPercent}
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

      <div className="px-4 pb-4">
        <CanvasControlResetButton
          disabled={!isModified}
          onClick={handleReset}
        />
      </div>
    </>
  );
};
