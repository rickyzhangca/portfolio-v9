import type { CSSProperties, FocusEvent } from "react";
import keysImage from "@/assets/id1/id1-keys.webp";
import { ID1_BAKE_FRAME, ID1_SCREEN, type Id1Paddle } from "@/lib/id1";

/** The 2.5D curved obsidian cover glass inside the 1.4px diamond-cut chamfer. */
export const GLASS_INSET = ID1_SCREEN.chamfer + ID1_SCREEN.ledge;
export const GLASS = {
  height: ID1_SCREEN.height - GLASS_INSET * 2,
  radius: Math.max(ID1_SCREEN.radius - GLASS_INSET, 1),
  width: ID1_SCREEN.width - GLASS_INSET * 2,
  x: ID1_SCREEN.x + GLASS_INSET,
  y: ID1_SCREEN.y + GLASS_INSET,
};
/** Active OLED silicon die inset inside the outer dead-black glass mask. */
export const OLED_DIE_INSET = 3.5;
export const OLED_GRID_STYLE = {
  backgroundImage:
    "linear-gradient(to right, rgba(190,225,255,0.03) 0.5px, transparent 0.5px), linear-gradient(to bottom, rgba(190,225,255,0.03) 0.5px, transparent 0.5px)",
  backgroundSize: "1.5px 1.5px",
  borderRadius: Math.max(GLASS.radius - OLED_DIE_INSET + 0.5, 1.5),
  boxShadow: "inset 0 0 0 0.5px rgba(200,225,255,0.08)",
  inset: OLED_DIE_INSET,
} as const;
/**
 * Top cover-glass specular & 2.5D curved meniscus overlay layered ABOVE the
 * readout pixels so the dot matrix unmistakably sits beneath physical glass.
 */
export const GLASS_OVERLAY_STYLE = {
  background: [
    "linear-gradient(148deg, rgba(210,242,255,0.11) 0%, rgba(210,242,255,0.045) 26%, rgba(255,255,255,0) 44%)",
    "radial-gradient(ellipse 60% 45% at 0% 10%, rgba(195,240,255,0.16) 0%, rgba(195,240,255,0) 70%)",
  ].join(", "),
  boxShadow:
    "inset 1px 1px 1.8px rgba(195,240,255,0.22), inset -0.7px -0.7px 1.2px rgba(180,225,255,0.07)",
  opacity: "calc(1 - 0.58 * var(--night-surface, 0))",
} as const;

/**
 * The keys' backlight follows the room: off by day, fading in with
 * `--night-surface` as Nocturne falls, like a MacBook's ambient light sensor.
 */
export const ROOT_STYLE = {
  "--id1-backlight": "var(--night-surface, 0)",
} as CSSProperties;

/** How far a control is pressed toward its light guide, 0..1, for its legend. */
export const keyStyle = (travel: number, full: number) =>
  ({ "--id1-key": Math.min(1, travel / full).toFixed(3) }) as CSSProperties;

export const PADDLE_LABELS: Record<Id1Paddle, string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  twitter: "Twitter",
};

/**
 * The baked unit (`tools/blender/id1-bake.py`) as the DOM draws it without
 * the lamp: Cycles 90° plan renders of the chassis and movers in a cool
 * architectural studio. Night dims them with the room.
 */
export const BAKE_STYLE = {
  backgroundSize: `${ID1_BAKE_FRAME.width}px ${ID1_BAKE_FRAME.height}px`,
  filter:
    "brightness(calc(1 - 0.62 * var(--night-surface, 0))) saturate(calc(1 - 0.2 * var(--night-surface, 0)))",
} as const;
const KEYS_BACKGROUND = `url(${keysImage})`;
/** A slice of the movers' render, placed at (x, y) on the faceplate. */
export const keysAt = (x: number, y: number) => ({
  ...BAKE_STYLE,
  backgroundImage: KEYS_BACKGROUND,
  backgroundPosition: `${ID1_BAKE_FRAME.x - x}px ${ID1_BAKE_FRAME.y - y}px`,
});

/** No focus ring: the site shows none. */
export const FOCUS_RING = "outline-none";

export const isFocusVisible = (event: FocusEvent<HTMLElement>) => {
  try {
    return event.currentTarget.matches(":focus-visible");
  } catch {
    return true;
  }
};
