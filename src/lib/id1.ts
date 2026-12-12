/**
 * ID-9, the desk's comms unit: a machined bead-blasted bright-silver aluminium
 * slab in 90° plan view built on a strict 11px modular Swiss grid with a
 * recessed 2.5D curved-glass OLED display, a Univers TE40 Light `ID–9` mark,
 * a vertical TX-6 column of two proud circular CNC aluminium buttons (Copy on
 * top, Mail below), and three bottom-flush TP-7 hinged paddles (LinkedIn,
 * Twitter, GitHub).
 * The DOM card, its lit WebGPU twin, the Blender bake and the scenes share
 * these numbers. Units are the card's untransformed CSS px.
 */

/** Strict modular Swiss grid unit for every bezel wall and inter-zone gap. */
export const ID1_WALL = 11;
/** Vertical gap between the two stacked TX-6 circular bores. */
export const ID1_BUTTON_GAP = 6;

const TRAILING_SLASHES = /\/+$/u;
const TX6_HOLE_RADIUS = 15;
const TX6_BUTTON_RADIUS = 14.55;
const TX6_PROUD = 2.5;
const TX6_BEVEL = 1.3;

/** The chassis's plan footprint, as the DOM card lays it out: 11 + 30 + 6 + 30 + 11 = 88. */
export const ID1_SIZE = {
  height: ID1_WALL * 2 + TX6_HOLE_RADIUS * 4 + ID1_BUTTON_GAP,
  width: 382,
} as const;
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

/**
 * Middle column: two stacked proud TX-6 circular CNC aluminium buttons
 * (Copy on top aligned with the display's top edge, Mail below aligned with
 * the bottom bezel wall), 11px right of the display and 11px left of the paddles.
 */
const TX6_COL_CX = ID1_SCREEN.x + ID1_SCREEN.width + ID1_WALL + TX6_HOLE_RADIUS;
const COPY_CY = ID1_WALL + TX6_HOLE_RADIUS;
const MAIL_CY = ID1_SIZE.height - ID1_WALL - TX6_HOLE_RADIUS;

export const ID1_COPY = {
  bevel: TX6_BEVEL,
  cx: TX6_COL_CX,
  cy: COPY_CY,
  holeRadius: TX6_HOLE_RADIUS,
  proud: TX6_PROUD,
  radius: TX6_BUTTON_RADIUS,
  size: TX6_BUTTON_RADIUS * 2,
  x: TX6_COL_CX - TX6_BUTTON_RADIUS,
  y: COPY_CY - TX6_BUTTON_RADIUS,
} as const;

export const ID1_MAIL = {
  bevel: TX6_BEVEL,
  cx: TX6_COL_CX,
  cy: MAIL_CY,
  holeRadius: TX6_HOLE_RADIUS,
  proud: TX6_PROUD,
  radius: TX6_BUTTON_RADIUS,
  size: TX6_BUTTON_RADIUS * 2,
  x: TX6_COL_CX - TX6_BUTTON_RADIUS,
  y: MAIL_CY - TX6_BUTTON_RADIUS,
} as const;

/** Optical placement of the ID–9 wordmark: aligned with inner OLED die & bottom button axis. */
export const ID1_WORDMARK_X = ID1_WALL + 4;
export const ID1_WORDMARK_Y = MAIL_CY;

/** The three TP-7 paddles' pocket, 11px right of the stacked TX-6 button column. */
const PADDLE_SLIT = 1;
const PADDLE_COUNT = 3;
const PADDLE_WIDTH = 39;
const POCKET_LEFT_GAP = 2;
const POCKET_TOP_GAP = 1.6;
const POCKET_X = TX6_COL_CX + TX6_HOLE_RADIUS + ID1_WALL;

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
  copyHover: 0.85,
  copyPressed: 2.1,
  mailHover: 0.85,
  mailPressed: 2.1,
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
  links: Record<Id1Paddle, string>;
}

/**
 * A profile's handle as the display prints it: LinkedIn's `/in/<name>` path,
 * `@<name>` for the others, taken from the profile URL.
 */
export const getId1Handle = (paddle: Id1Paddle, url: string): string => {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }
  const trimmed = path.replace(TRAILING_SLASHES, "");
  if (paddle === "linkedin") {
    return trimmed;
  }
  return `@${trimmed.split("/").pop() ?? ""}`;
};

/**
 * What the one-line display reads: the address at rest and over the screen,
 * what a control will do (or the profile's handle) while it is under the
 * pointer or focused, and
 * COPIED (or COPY FAILED) for a moment after a copy.
 */
export const getId1Readout = (
  control: Id1Control | null,
  notice: Id1Notice | null,
  { email, links }: Id1ReadoutSource
): string => {
  if (notice === "copied") {
    return "COPIED";
  }
  if (notice === "failed") {
    return "COPY FAILED";
  }
  switch (control) {
    case "copy":
      return "COPY EMAIL";
    case "mail":
      return "SEND MAIL ↗";
    case "linkedin":
    case "twitter":
    case "github":
      return `${getId1Handle(control, links[control])} ↗`;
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
