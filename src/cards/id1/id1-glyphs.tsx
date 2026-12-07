import type { JSX } from "react";
import type { Id1Paddle } from "@/lib/id1";

/**
 * Legends are cut through the anodising over a light guide, as a MacBook's
 * keycaps are: charcoal ink by day, and at night (`--id1-backlight`, set on
 * the card from the room's `--night-surface`) light from below shines
 * through them: a cool white core whose light stays on the cut, with only
 * a hairline of bloom at its edge (a precise light guide, not a lamp).
 * `--id1-key` (0..1, set per control) brightens a key as it is pressed,
 * which lowers it onto the light guide.
 */
const BACKLIGHT = "var(--id1-backlight, 0)";
const KEY_GAIN = "(1 + 0.35 * var(--id1-key, 0))";

/** Laser-etched charcoal legend ink by day, lit cool white at night. */
const LEGEND = "currentColor";
const LEGEND_STYLE = {
  color: `color-mix(in srgb, #2a2d33, #f2f6ff calc(${BACKLIGHT} * 100%))`,
  filter: [
    `drop-shadow(0 0 0.35px rgb(236 244 255 / calc(0.32 * ${BACKLIGHT} * ${KEY_GAIN})))`,
    `drop-shadow(0 0 0.9px rgb(180 210 255 / calc(0.1 * ${BACKLIGHT} * ${KEY_GAIN})))`,
  ].join(" "),
} as const;

/**
 * Printed marks that carry no light (the wordmark): charcoal by day; at night
 * the etch lifts to a soft grey so it still reads on the dimmed aluminium,
 * well below the backlit legends.
 */
const INK_STYLE = {
  color:
    "color-mix(in srgb, #353840, #8c929d calc(var(--night-surface, 0) * 100%))",
} as const;

/**
 * Solid TE Vermilion (#FF4814) geometric envelope centered on the bottom proud
 * TX-6 silver aluminium mail button, with a crisp negative-space flap cutout;
 * at night a red window glowing over the backlight.
 */
export const MailGlyph = () => (
  <svg
    aria-hidden="true"
    height="10"
    style={{
      color: `color-mix(in srgb, #FF4814, #ff6b3d calc(${BACKLIGHT} * 100%))`,
      filter: [
        `drop-shadow(0 0 0.35px rgb(255 140 100 / calc(0.32 * ${BACKLIGHT} * ${KEY_GAIN})))`,
        `drop-shadow(0 0 0.9px rgb(255 84 30 / calc(0.12 * ${BACKLIGHT} * ${KEY_GAIN})))`,
      ].join(" "),
    }}
    viewBox="0 0 14 10"
    width="14"
  >
    <path
      d="M1.25.25h11.5c.2 0 .38.06.53.16L7 5.15.72.41C.87.31 1.05.25 1.25.25M.25 1.28c0-.16.05-.31.13-.44l6.02 4.55a.98.98 0 0 0 1.2 0l6.02-4.55c.08.13.13.28.13.44v7.47a1 1 0 0 1-1 1H1.25a1 1 0 0 1-1-1z"
      fill="currentColor"
    />
  </svg>
);

/** LinkedIn's monochrome mark: a rounded square with the "in" cut through. */
const LinkedinGlyph = () => (
  <svg
    aria-hidden="true"
    fill={LEGEND}
    height="12.5"
    style={LEGEND_STYLE}
    viewBox="0 0 72 72"
    width="12.5"
  >
    <path
      d="M8 72h56a8 8 0 0 0 8-8V8a8 8 0 0 0-8-8H8a8 8 0 0 0-8 8v56a8 8 0 0 0 8 8ZM62 62H51.32V43.8c0-4.99-1.9-7.78-5.85-7.78-4.3 0-6.54 2.9-6.54 7.78V62h-10.3V27.33h10.3v4.67s3.1-5.73 10.45-5.73C56.74 26.27 62 30.76 62 40.05ZM16.35 22.8A6.37 6.37 0 0 1 10 16.4 6.37 6.37 0 0 1 16.35 10a6.37 6.37 0 0 1 6.35 6.4 6.37 6.37 0 0 1-6.35 6.4ZM11.03 62h10.74V27.33H11.03Z"
      fillRule="evenodd"
    />
  </svg>
);

const TwitterGlyph = () => (
  <svg
    aria-hidden="true"
    fill={LEGEND}
    height="11.75"
    style={LEGEND_STYLE}
    viewBox="0 0 24 20"
    width="13.5"
  >
    <path d="M21.543 4.979c.015.217.015.434.015.653C21.558 12.305 16.605 20 7.548 20v-.004A13.7 13.7 0 0 1 0 17.732q.584.072 1.172.073a9.73 9.73 0 0 0 6.115-2.166c-2.107-.04-3.954-1.45-4.6-3.506a4.8 4.8 0 0 0 2.223-.087C2.613 11.57.96 9.5.96 7.096v-.064a4.8 4.8 0 0 0 2.235.632C1.032 6.18.365 3.229 1.671.92c2.5 3.155 6.189 5.073 10.148 5.276a5.14 5.14 0 0 1 1.425-4.825 4.843 4.843 0 0 1 6.966.22A9.7 9.7 0 0 0 23.337.364a5.05 5.05 0 0 1-2.165 2.793A9.6 9.6 0 0 0 24 2.363a10.2 10.2 0 0 1-2.457 2.616" />
  </svg>
);

const GithubGlyph = () => (
  <svg
    aria-hidden="true"
    fill={LEGEND}
    height="13.5"
    style={LEGEND_STYLE}
    viewBox="0 0 24 24"
    width="13.5"
  >
    <path d="M12 0C5.37 0 0 5.277 0 11.791c0 5.217 3.435 9.625 8.205 11.186.6.103.824-.25.824-.56 0-.28-.014-1.208-.014-2.195-3.015.545-3.795-.723-4.035-1.385-.135-.34-.72-1.386-1.23-1.666-.42-.222-1.02-.767-.015-.781.945-.015 1.62.854 1.845 1.209 1.08 1.782 2.805 1.282 3.495.972.105-.767.42-1.282.765-1.577-2.67-.295-5.46-1.312-5.46-5.823 0-1.282.465-2.343 1.23-3.168-.12-.295-.54-1.503.12-3.125 0 0 1.005-.308 3.3 1.21.976-.267 1.986-.4 3-.398 1.02 0 2.04.132 3 .397 2.295-1.532 3.3-1.209 3.3-1.209.66 1.622.24 2.83.12 3.125.765.825 1.23 1.873 1.23 3.168 0 4.526-2.805 5.528-5.475 5.823.435.369.81 1.076.81 2.181 0 1.577-.015 2.845-.015 3.243 0 .31.225.677.825.56C20.565 21.415 24 16.993 24 11.79 24 5.277 18.63 0 12 0" />
  </svg>
);

/**
 * Exact `ID–9` vector outline extracted from Univers TE40 Light (matching the
 * TX–6 faceplate engraving weight and wide en-dash).
 */
export const Id1Wordmark = () => (
  <svg
    aria-hidden="true"
    className="block"
    fill="currentColor"
    height="11"
    style={INK_STYLE}
    viewBox="0 0 24.36 10"
    width="26.8"
  >
    <path
      d="M0.87 0.15C0.87 3.36 0.87 6.57 0.87 9.79C0.58 9.79 0.29 9.79 0.00 9.79C0.00 6.57 0.00 3.36 0.00 0.15C0.29 0.15 0.58 0.15 0.87 0.15ZM9.77 4.93C9.77 6.23 9.47 7.37 8.83 8.23C8.19 9.08 7.20 9.63 5.83 9.75C5.56 9.77 5.29 9.79 5.03 9.79C4.08 9.79 3.14 9.79 2.20 9.79C2.20 6.57 2.20 3.36 2.20 0.15C3.07 0.15 3.93 0.15 4.80 0.15C5.45 0.15 6.00 0.14 6.49 0.23C6.97 0.31 7.43 0.47 7.92 0.79C8.57 1.21 9.05 1.81 9.35 2.53C9.64 3.25 9.77 4.08 9.77 4.93ZM3.07 9.07C3.72 9.07 4.37 9.07 5.03 9.07C6.43 9.07 7.38 8.69 8.00 7.99C8.61 7.29 8.87 6.25 8.87 4.92C8.87 4.27 8.79 3.59 8.57 2.97C8.36 2.36 8.00 1.82 7.43 1.41C7.05 1.15 6.60 0.99 6.13 0.93C5.67 0.88 5.19 0.87 4.75 0.87C4.19 0.87 3.63 0.87 3.07 0.87C3.07 3.60 3.07 6.33 3.07 9.07ZM17.37 6.03C17.37 6.21 17.37 6.40 17.37 6.59C15.15 6.59 12.93 6.59 10.71 6.59C10.71 6.40 10.71 6.21 10.71 6.03C12.93 6.03 15.15 6.03 17.37 6.03ZM24.36 4.48C24.36 5.21 24.33 6.06 24.17 6.87C24.01 7.68 23.75 8.47 23.28 9.04C22.80 9.63 22.13 10.00 21.19 10.00C20.40 10.00 19.72 9.79 19.24 9.36C18.75 8.95 18.44 8.31 18.39 7.45C18.70 7.45 19.02 7.45 19.33 7.45C19.39 8.61 20.01 9.21 21.17 9.21C22.28 9.21 22.85 8.53 23.17 7.60C23.49 6.67 23.53 5.51 23.57 4.51C23.05 5.56 22.24 6.08 21.13 6.08C20.28 6.08 19.58 5.75 19.08 5.21C18.59 4.68 18.31 3.91 18.31 3.04C18.31 2.13 18.63 1.36 19.16 0.83C19.69 0.29 20.45 -0.01 21.32 0.00C22.45 0.01 23.21 0.49 23.69 1.29C24.17 2.09 24.36 3.20 24.36 4.48ZM19.19 3.04C19.19 3.68 19.38 4.25 19.71 4.67C20.04 5.09 20.55 5.33 21.19 5.33C21.84 5.33 22.40 5.11 22.79 4.68C23.16 4.27 23.37 3.69 23.37 3.00C23.37 2.36 23.18 1.79 22.81 1.37C22.45 0.96 21.95 0.72 21.32 0.72C20.68 0.72 20.15 0.97 19.77 1.39C19.40 1.80 19.19 2.39 19.19 3.04Z"
      fillRule="evenodd"
    />
  </svg>
);

/** Laser-etched geometric copy mark centered on the top proud TX-6 copy button. */
export const CopyGlyph = () => (
  <svg
    aria-hidden="true"
    className="block"
    fill="none"
    height="10.5"
    stroke={LEGEND}
    strokeLinecap="butt"
    strokeLinejoin="miter"
    strokeWidth="1.08"
    style={LEGEND_STYLE}
    viewBox="0 0 10 10"
    width="10.5"
  >
    <rect height="5.5" rx="0.25" width="5.5" x="3.6" y="3.6" />
    <path d="M2.3 6.4H1.05A.25.25 0 0 1 .8 6.15V1.05A.25.25 0 0 1 1.05.8h5.1a.25.25 0 0 1 .25.25V2.3" />
  </svg>
);

export const ID1_GLYPHS: Record<Id1Paddle, () => JSX.Element> = {
  github: GithubGlyph,
  linkedin: LinkedinGlyph,
  twitter: TwitterGlyph,
};
