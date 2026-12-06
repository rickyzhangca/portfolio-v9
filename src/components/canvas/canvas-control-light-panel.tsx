import { useAtom, useAtomValue } from "jotai";
import { useCallback, useLayoutEffect, useRef } from "react";
import { lampConfigAtom, lightingModeAtom } from "@/context/atoms";
import {
  DEFAULT_LAMP_CONFIG,
  getNocturneHorizonAnchor,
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
import { CanvasControlActions } from "./canvas-control-actions";
import { CanvasControlSlider } from "./canvas-control-slider";

/**
 * The preview is a small desk, so lengths are scaled down to keep each
 * setting visible: the pool shrinks with the desk, and the lamp hangs
 * proportionally lower over cards standing proportionally higher, which
 * keeps the real shadows' proportions at a size that reads.
 */
/** As wide as the popover (18.5rem) inside its 1.5px rim. */
const PREVIEW_WIDTH = 293;
const PREVIEW_HEIGHT = 192;
const PREVIEW_POOL_SCALE = 0.12;
const PREVIEW_HEIGHT_SCALE = 0.25;
/**
 * The real room dims a whole desk around a wide pool. Seen whole in a small
 * frame it read as a dark box, so the preview dims half as much.
 */
const PREVIEW_DIM_SCALE = 0.5;
const PREVIEW_CARD_LIFT = 24;
const PREVIEW_CARDS = [
  { height: 34, tint: "16 185 129", width: 48, x: 32, y: 116 },
  { height: 34, tint: "86 164 196", width: 48, x: 186, y: 24 },
  { height: 34, tint: "235 158 84", width: 48, x: 206, y: 128 },
] as const;
/** The lamp circles the desk. */
const ORBIT = { period: 7000, radiusX: 84, radiusY: 40, x: 148, y: 96 };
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

const LightSlider = ({ onChange, setting, ...props }: LightSliderProps) => {
  const handleChange = useCallback(
    (next: number) => onChange(setting, next),
    [onChange, setting]
  );
  return <CanvasControlSlider onChange={handleChange} {...props} />;
};

const formatPx = (value: number) => `${value}px`;
const formatDeg = (value: number) => `${Math.round(value)}°`;
const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * A small desk under the active studio rig:
 * - In Desk Lamp mode, the pool and shadows of a lamp circling the desk.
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
    let frame = 0;

    const paint = () => {
      const { heightPx, poolRadiusPx, roomDim } = configRef.current;
      if (roomRef.current) {
        roomRef.current.style.background = getRoomGradient(
          {
            poolRadiusPx: poolRadiusPx * PREVIEW_POOL_SCALE,
            roomDim: roomDim * PREVIEW_DIM_SCALE,
          },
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
      // Reduced motion keeps the lamp still; the sliders still repaint it.
      if (!isReduced) {
        Object.assign(lamp, orbitAt(time));
      }
      paint();
    };

    paint();
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isNocturne]);

  return (
    <div
      className={tw(
        // Bleeds through the popover's padding, stopping short of the
        // glass's own hairline rim so it runs unbroken.
        "relative -mx-[calc(0.75rem_-_1.5px)] h-48 overflow-hidden",
        isNocturne ? "bg-[#07090d]" : "bg-background1"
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

/** The playground's Light tab: the Desk Lamp or Nocturne rig's settings. */
export const CanvasControlLightPanel = () => {
  const [config, setConfig] = useAtom(lampConfigAtom);
  const lightingMode = useAtomValue(lightingModeAtom);
  const isNocturne = lightingMode === "nocturne";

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
      <LightPreview config={config} mode={lightingMode} />

      <div className="flex flex-col gap-4 px-1">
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

      <CanvasControlActions
        isResetDisabled={!isModified}
        onReset={handleReset}
      />
    </>
  );
};
