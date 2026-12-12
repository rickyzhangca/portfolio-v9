const TRAILING_SLASHES = /\/+$/u;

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
