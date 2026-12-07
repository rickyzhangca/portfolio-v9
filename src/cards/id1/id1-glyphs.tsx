import type { JSX } from "react";
import type { Id1Paddle } from "@/lib/id1";

/** Laser-etched charcoal legend ink on the paddles. */
const INK = "#2a2d33";
const INK_FILTER = {
  filter: "brightness(calc(1 - 0.35 * var(--night-surface, 0)))",
} as const;

/**
 * Solid TE Vermilion (#FF4814) geometric envelope centered on the proud TX-6
 * cool-silver aluminium mail button, with a crisp negative-space flap cutout
 * so the live metallic sheen gleams through the lines.
 */
export const MailGlyph = () => (
  <svg
    aria-hidden="true"
    height="10.5"
    style={{
      filter:
        "brightness(calc(1 - 0.34 * var(--night-surface, 0))) saturate(calc(1 - 0.12 * var(--night-surface, 0)))",
    }}
    viewBox="0 0 14 10"
    width="14.5"
  >
    <path
      d="M1.25.25h11.5c.2 0 .38.06.53.16L7 5.15.72.41C.87.31 1.05.25 1.25.25M.25 1.28c0-.16.05-.31.13-.44l6.02 4.55a.98.98 0 0 0 1.2 0l6.02-4.55c.08.13.13.28.13.44v7.47a1 1 0 0 1-1 1H1.25a1 1 0 0 1-1-1z"
      fill="#FF4814"
    />
  </svg>
);

const LinkedinGlyph = () => (
  <svg
    aria-hidden="true"
    fill={INK}
    height="11.5"
    style={INK_FILTER}
    viewBox="0 0 12 12"
    width="11.5"
  >
    <circle cx="1.95" cy="1.85" r="1.3" />
    <rect height="7.3" rx="0.2" width="2.2" x="0.85" y="4.2" />
    <path d="M4.75 4.2h2.05v1.05c.45-.78 1.3-1.25 2.35-1.25 1.8 0 2.8 1.12 2.8 3.12v4.38H9.8V7.45c0-1.05-.46-1.62-1.32-1.62-.96 0-1.63.66-1.63 1.77v3.9h-2.1z" />
  </svg>
);

const TwitterGlyph = () => (
  <svg
    aria-hidden="true"
    fill={INK}
    height="10.5"
    style={INK_FILTER}
    viewBox="0 0 24 20"
    width="12"
  >
    <path d="M21.543 4.979c.015.217.015.434.015.653C21.558 12.305 16.605 20 7.548 20v-.004A13.7 13.7 0 0 1 0 17.732q.584.072 1.172.073a9.73 9.73 0 0 0 6.115-2.166c-2.107-.04-3.954-1.45-4.6-3.506a4.8 4.8 0 0 0 2.223-.087C2.613 11.57.96 9.5.96 7.096v-.064a4.8 4.8 0 0 0 2.235.632C1.032 6.18.365 3.229 1.671.92c2.5 3.155 6.189 5.073 10.148 5.276a5.14 5.14 0 0 1 1.425-4.825 4.843 4.843 0 0 1 6.966.22A9.7 9.7 0 0 0 23.337.364a5.05 5.05 0 0 1-2.165 2.793A9.6 9.6 0 0 0 24 2.363a10.2 10.2 0 0 1-2.457 2.616" />
  </svg>
);

const GithubGlyph = () => (
  <svg
    aria-hidden="true"
    fill={INK}
    height="12"
    style={INK_FILTER}
    viewBox="0 0 24 24"
    width="12"
  >
    <path d="M12 0C5.37 0 0 5.277 0 11.791c0 5.217 3.435 9.625 8.205 11.186.6.103.824-.25.824-.56 0-.28-.014-1.208-.014-2.195-3.015.545-3.795-.723-4.035-1.385-.135-.34-.72-1.386-1.23-1.666-.42-.222-1.02-.767-.015-.781.945-.015 1.62.854 1.845 1.209 1.08 1.782 2.805 1.282 3.495.972.105-.767.42-1.282.765-1.577-2.67-.295-5.46-1.312-5.46-5.823 0-1.282.465-2.343 1.23-3.168-.12-.295-.54-1.503.12-3.125 0 0 1.005-.308 3.3 1.21.976-.267 1.986-.4 3-.398 1.02 0 2.04.132 3 .397 2.295-1.532 3.3-1.209 3.3-1.209.66 1.622.24 2.83.12 3.125.765.825 1.23 1.873 1.23 3.168 0 4.526-2.805 5.528-5.475 5.823.435.369.81 1.076.81 2.181 0 1.577-.015 2.845-.015 3.243 0 .31.225.677.825.56C20.565 21.415 24 16.993 24 11.79 24 5.277 18.63 0 12 0" />
  </svg>
);

/**
 * Exact `ID–1` vector outline extracted from Univers TE40 Light (matching the
 * TX–6 faceplate engraving weight and wide en-dash).
 */
export const Id1Wordmark = () => (
  <svg
    aria-hidden="true"
    className="block"
    fill="#3a3d44"
    height="11"
    style={INK_FILTER}
    viewBox="0 0 22.02 10"
    width="24.2"
  >
    <path
      d="M0.90 0.00C0.90 3.33 0.90 6.67 0.90 10.00C0.60 10.00 0.30 10.00 0.00 10.00C0.00 6.67 0.00 3.33 0.00 0.00C0.30 0.00 0.60 0.00 0.90 0.00ZM10.14 4.97C10.14 6.31 9.82 7.50 9.16 8.38C8.49 9.27 7.47 9.83 6.04 9.96C5.77 9.99 5.49 10.00 5.21 10.00C4.24 10.00 3.26 10.00 2.28 10.00C2.28 6.67 2.28 3.33 2.28 0.00C3.18 0.00 4.08 0.00 4.98 0.00C5.66 0.00 6.22 0.00 6.74 0.08C7.23 0.17 7.71 0.33 8.22 0.66C8.89 1.11 9.39 1.73 9.70 2.48C10.00 3.22 10.14 4.08 10.14 4.97ZM3.18 9.25C3.86 9.25 4.54 9.25 5.21 9.25C6.67 9.25 7.66 8.86 8.30 8.13C8.93 7.41 9.20 6.33 9.20 4.95C9.20 4.27 9.11 3.57 8.89 2.93C8.67 2.30 8.30 1.74 7.70 1.31C7.32 1.04 6.85 0.87 6.36 0.82C5.88 0.76 5.38 0.75 4.92 0.75C4.34 0.75 3.76 0.75 3.18 0.75C3.18 3.58 3.18 6.42 3.18 9.25ZM18.02 6.10C18.02 6.29 18.02 6.49 18.02 6.68C15.72 6.68 13.41 6.68 11.11 6.68C11.11 6.49 11.11 6.29 11.11 6.10C13.41 6.10 15.72 6.10 18.02 6.10ZM21.22 0.00C21.48 0.00 21.75 0.00 22.02 0.00C22.02 3.33 22.02 6.67 22.02 10.00C21.73 10.00 21.45 10.00 21.16 10.00C21.16 6.99 21.16 3.99 21.16 0.98C20.82 1.30 20.54 1.51 20.21 1.72C19.88 1.92 19.50 2.13 18.99 2.42C18.99 2.13 18.99 1.85 18.99 1.56C19.88 1.18 20.54 0.68 21.22 0.00Z"
      fillRule="evenodd"
    />
  </svg>
);

/** Laser-etched micro copy mark centered on the 22px concave copy button. */
export const CopyGlyph = () => (
  <svg
    aria-hidden="true"
    className="block"
    fill="none"
    height="8"
    stroke="#444950"
    strokeLinecap="butt"
    strokeLinejoin="miter"
    strokeWidth="0.9"
    style={{ ...INK_FILTER, opacity: 0.88 }}
    viewBox="0 0 10 10"
    width="8"
  >
    <rect height="5.6" rx="0.2" width="5.6" x="3.6" y="3.6" />
    <path d="M2.4 6.4H1a.2.2 0 0 1-.2-.2V1a.2.2 0 0 1 .2-.2h5.2a.2.2 0 0 1 .2.2v1.4" />
  </svg>
);

export const ID1_GLYPHS: Record<Id1Paddle, () => JSX.Element> = {
  github: GithubGlyph,
  linkedin: LinkedinGlyph,
  twitter: TwitterGlyph,
};
