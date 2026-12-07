/**
 * ID-1, the desk's comms unit: a machined bead-blasted cool-silver aluminium
 * slab in 90° plan view built on a strict 11px modular Swiss grid with a
 * recessed 2.5D curved-glass OLED display, a flush matte LED telemetry
 * indicator, a 22px concave copy button, a proud TX-6 circular CNC aluminium
 * mail button, and three bottom-flush TP-7 hinged paddles (LinkedIn, Twitter,
 * GitHub).
 * The DOM card, its lit WebGPU twin, the Blender bake and the scenes share
 * these numbers. Units are the card's untransformed CSS px.
 */

/** Strict modular Swiss grid unit for every bezel wall and inter-zone gap. */
export const ID1_WALL = 11;
/** The chassis's plan footprint, as the DOM card lays it out. */
export const ID1_SIZE = { height: 86, width: 394 } as const;
/**
 * Physical 3D elevation above the z = 0 desk for shadows and lighting
 * vectors; never added to the 2D plan height.
 */
export const ID1_THICKNESS = 14;
/** Generous outer corner radius in plan, concentric with ID1_WALL. */
export const ID1_RADIUS = 11.5;
/** Crisp 1.55px 45° CNC perimeter chamfer round the faceplate edge (TX-6 profile). */
export const ID1_EDGE_ROLL = 1.55;

/**
 * The display window, as the TP-7's: a 1.4px 45° diamond-cut aluminium
 * chamfer cradling curved 2.5D obsidian cover glass over a recessed OLED die.
 */
export const ID1_SCREEN = {
  /** The polished 45° chamfer's width round the window. */
  chamfer: 1.4,
  /** No bright inner shelf; the chamfer drops straight to the 2.5D glass. */
  ledge: 0,
  height: 31,
  radius: 4.5,
  width: 198,
  x: ID1_WALL,
  y: ID1_WALL,
} as const;

/** The row below the display: the ID-1 mark, the LED and the copy button. */
const ROW_CENTER = (ID1_SCREEN.y + ID1_SCREEN.height + ID1_SIZE.height) / 2;

/** Optical inset of the ID-1 wordmark, aligned with the inner OLED die edge. */
export const ID1_WORDMARK_X = ID1_WALL + 5;

/** The 22px round concave copy button, right-aligned with the display's right edge. */
const COPY_SIZE = ID1_WALL * 2;
export const ID1_COPY = {
  /** Radius of the machined hole: a 0.65px hairline gap round the button. */
  holeRadius: COPY_SIZE / 2 + 0.65,
  /** Diameter of the button's concave face. */
  size: COPY_SIZE,
  x: ID1_SCREEN.x + ID1_SCREEN.width - COPY_SIZE,
  y: ROW_CENTER - COPY_SIZE / 2,
} as const;

/** The flush, ringless matte LED diffuser disc left of the copy button. */
export const ID1_LED = {
  size: 8.5,
  x: ID1_COPY.x - 12,
  y: ROW_CENTER,
} as const;

/**
 * Middle column: proud TX-6 circular tactile mail button in matching cool-silver
 * bead-blasted CNC aluminium, standing 2.6px proud out of a precision 42px
 * circular bore (0.45px hairline clearance, 1.4px 45° machined button bevel)
 * 11px right of the left column and 22px (2 x WALL) from top and bottom edges.
 */
const MAIL_HOLE_RADIUS = 21;
const MAIL_BUTTON_RADIUS = 20.55;
const MAIL_PROUD = 2.6;
const MAIL_CX = ID1_SCREEN.x + ID1_SCREEN.width + ID1_WALL + MAIL_HOLE_RADIUS;
const MAIL_CY = ID1_SIZE.height / 2;
export const ID1_MAIL = {
  bevel: 1.4,
  cx: MAIL_CX,
  cy: MAIL_CY,
  holeRadius: MAIL_HOLE_RADIUS,
  proud: MAIL_PROUD,
  radius: MAIL_BUTTON_RADIUS,
  size: MAIL_BUTTON_RADIUS * 2,
  x: MAIL_CX - MAIL_BUTTON_RADIUS,
  y: MAIL_CY - MAIL_BUTTON_RADIUS,
} as const;

/** The three TP-7 paddles' pocket, 11px right of the mail bore. */
const PADDLE_SLIT = 1;
const PADDLE_COUNT = 3;
const PADDLE_WIDTH = 39;
const POCKET_LEFT_GAP = 2;
const POCKET_TOP_GAP = 1.6;
const POCKET_X = MAIL_CX + MAIL_HOLE_RADIUS + ID1_WALL;

/**
 * The paddle pocket: recessed dark U-channel cut from the chassis's
 * bottom-right corner so the three paddles break the edge cleanly with no
 * protruding chin or underbite.
 */
export const ID1_POCKET = {
  /** Recessed dark floor height in 3D Z, visible only through the slits. */
  floor: 6,
  /** Dark gap between the pocket's left wall and the first paddle. */
  leftGap: POCKET_LEFT_GAP,
  /** Dark gap between the pocket's top wall and the paddles' hinge roll. */
  topGap: POCKET_TOP_GAP,
  x: POCKET_X,
  y: ID1_WALL,
} as const;

/**
 * Three equal-width hinged paddles, flush with the chassis's right and bottom
 * edges: generous 8px cylindrical roll along the top hinge, dead-flat vertical
 * face below, razor-thin 1px slits between keys.
 */
const PADDLE_X = POCKET_X + POCKET_LEFT_GAP;
export const ID1_PADDLES = {
  count: PADDLE_COUNT,
  /** Physical plate thickness in 3D Z. */
  depth: 6.5,
  /** Gap between the pocket's back wall and the paddles' top hinge roll. */
  hingeGap: POCKET_TOP_GAP,
  /** Width of the smooth top cylindrical hinge roll, in px. */
  hingeRoll: 8,
  height: ID1_SIZE.height - ID1_POCKET.y - POCKET_TOP_GAP,
  /** Inner plan corner radius (the outer bottom-right corner follows ID1_RADIUS). */
  radius: 0.8,
  /** Where each paddle's legend sits, as a share of its height below the roll. */
  legendAt: 0.36,
  slit: PADDLE_SLIT,
  width: PADDLE_WIDTH,
  x: PADDLE_X,
  y: ID1_POCKET.y + POCKET_TOP_GAP,
} as const;

/** A paddle's left edge in plan. */
export const getPaddleX = (index: number) =>
  ID1_PADDLES.x + index * (ID1_PADDLES.width + ID1_PADDLES.slit);

/**
 * The 90° plan frame `tools/blender/id1-bake.py` renders, in the card's px:
 * the faceplate plus a 4px margin on every side, with zero front-wall overhang.
 */
export const ID1_BAKE_FRAME = {
  height: ID1_SIZE.height + 8,
  width: ID1_SIZE.width + 8,
  x: -4,
  y: -4,
} as const;

/**
 * How far a paddle's free edge depresses in 3D Z (driving hinge pitch and
 * slit occlusion), the circular mail button's depression, and the copy
 * button's dip, in px.
 */
export const ID1_TRAVEL = {
  copyHover: 0.7,
  copyPressed: 1.8,
  mailHover: 0.85,
  mailPressed: 2.2,
  paddleHover: 1,
  paddlePressed: 2.4,
} as const;

/** A press shows at least this long, in ms. */
export const ID1_MIN_PRESS_MS = 120;
/** How long the display holds COPIED, in ms. */
export const ID1_COPIED_MS = 900;

export type Id1Paddle = "github" | "linkedin" | "twitter";
export type Id1Control = Id1Paddle | "copy" | "mail" | "screen";

/** The three bottom-flush hinged paddles, left to right. */
export const ID1_PADDLE_ORDER: readonly Id1Paddle[] = [
  "linkedin",
  "twitter",
  "github",
];

/** What the display announces over the live readout, for a moment. */
export type Id1Notice = "copied" | "failed";

export interface Id1ReadoutSource {
  email: string;
}

/**
 * What the one-line display reads: the address at rest and over the screen,
 * what a control will do while it is under the pointer or focused, and
 * COPIED (or COPY FAILED) for a moment after a copy.
 */
export const getId1Readout = (
  control: Id1Control | null,
  notice: Id1Notice | null,
  { email }: Id1ReadoutSource
): string => {
  if (notice === "copied") {
    return "COPIED";
  }
  if (notice === "failed") {
    return "COPY FAILED";
  }
  switch (control) {
    case "copy":
      return "COPY ADDRESS";
    case "mail":
      return "SEND MAIL ↗";
    case "linkedin":
      return "LINKEDIN ↗";
    case "twitter":
      return "TWITTER ↗";
    case "github":
      return "GITHUB ↗";
    default:
      return email;
  }
};

/** Eases value toward target at rate per second, landing on it exactly. */
export const easeToward = (
  value: number,
  target: number,
  rate: number,
  elapsed: number
) => {
  const next = value + (target - value) * (1 - Math.exp(-elapsed * rate));
  return Math.abs(next - target) < 1e-4 ? target : next;
};

/**
 * Hardware telemetry LED:
 * - Off (`0`) when idle;
 * - Steady warm glow (`ID1_LED_ARMED = 0.52`) while hovering/focusing any control;
 * - Switching to any control (`null -> A` or `A -> B`) fires a crisp switch wink
 *   (dipping to `0.06` for `38ms`, spiking to `0.95` by `90ms`, then decaying
 *   exponentially over `110ms` back to exact `ID1_LED_ARMED` or `0`);
 * - Click / press / copy flashes immediately to `1.0` (`tau = 240ms`) and
 *   settles cleanly back to exact baseline so the WebGPU loop can sleep.
 */
export const ID1_LED_ARMED = 0.52;
export const ID1_LED_DIP_LEVEL = 0.06;
export const ID1_LED_DIP_MS = 38;
export const ID1_LED_RISE_MS = 90;
export const ID1_LED_BLIP_PEAK = 0.95;
export const ID1_LED_BLIP_MS = 110;
export const ID1_LED_FLASH_PEAK = 1;
export const ID1_LED_FLASH_MS = 240;
/** Time after which a blip/flash has guaranteed settled onto baseline. */
export const ID1_LED_BLIP_SETTLE_MS = 750;
export const ID1_LED_FLASH_SETTLE_MS = 1450;

const LED_SETTLE_EPSILON = 5e-3;

export const getLedLevel = (
  armed: boolean,
  sinceBlipMs: number | null,
  sinceFlashMs: number | null
): number => {
  const baseline = armed ? ID1_LED_ARMED : 0;
  let level = baseline;

  if (sinceBlipMs !== null && sinceBlipMs >= 0) {
    if (sinceBlipMs < ID1_LED_DIP_MS) {
      level = ID1_LED_DIP_LEVEL;
    } else if (sinceBlipMs < ID1_LED_RISE_MS) {
      const t =
        (sinceBlipMs - ID1_LED_DIP_MS) / (ID1_LED_RISE_MS - ID1_LED_DIP_MS);
      const eased = 1 - (1 - t) * (1 - t);
      level =
        ID1_LED_DIP_LEVEL + (ID1_LED_BLIP_PEAK - ID1_LED_DIP_LEVEL) * eased;
    } else {
      const decay =
        (ID1_LED_BLIP_PEAK - baseline) *
        Math.exp(-(sinceBlipMs - ID1_LED_RISE_MS) / ID1_LED_BLIP_MS);
      level = decay < LED_SETTLE_EPSILON ? baseline : baseline + decay;
    }
  }

  if (sinceFlashMs !== null && sinceFlashMs >= 0) {
    const decay =
      (ID1_LED_FLASH_PEAK - baseline) *
      Math.exp(-sinceFlashMs / ID1_LED_FLASH_MS);
    const flash = decay < LED_SETTLE_EPSILON ? baseline : baseline + decay;
    if (flash > baseline) {
      level = Math.max(level, flash);
    }
  }

  return level;
};
