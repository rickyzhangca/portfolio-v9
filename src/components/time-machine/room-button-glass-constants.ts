import { DESIGN_HEIGHT, type Rgb } from "@/components/liquid-glass/engine";

/** Squircle (superellipse, exponent 4) handle length, matching `time-machine.ts`. */
export const SQUIRCLE_HANDLE = 0.909;

/** Side of each room control button, in CSS px. */
export const BUTTON_PX = 56;
/**
 * Optical reference height in CSS px: taller than the 56px button so the rim
 * mirror (`MIRROR.reach * 96 ≈ 53px`) reaches across the gap to the window
 * edge above it without enlarging the button itself.
 */
export const REST_HEIGHT_PX = 96;
export const UNIT = REST_HEIGHT_PX / DESIGN_HEIGHT;
export const PAD_X = 8;
/**
 * Extra horizontal canvas margin for the close button, which morphs between a
 * wider horizontal pill (~88px, matching the date label) and the 56px circle
 * without resizing its canvas mid-animation.
 */
export const CLOSE_PAD_X = 28;
export const PAD_TOP = 10;
/** Matches GlassLayer's bottom shadow room for `restHeight = 96, swell = false`. */
export const PAD_BOTTOM = 81;
export const CANVAS_HEIGHT = BUTTON_PX + PAD_TOP + PAD_BOTTOM;

/** Room base colour near the bottom edge where the controls sit (`#0d0f13`). */
export const ROOM_SURFACE: Rgb = [13 / 255, 15 / 255, 19 / 255];
export const DARK_TINT: Rgb = [0, 0, 0];

export const ROOM_BASE_HEX = "#17191f";
export const ROOM_VIGNETTE_CENTER = "#22252e";
export const ROOM_VIGNETTE_EDGE = "#0d0f13";

/**
 * Downsampled screenshot width for 2D refraction/reflection blits. Each archive
 * screenshot is ~2720×1640; downsampling it once keeps per-frame blits in the
 * tens of microseconds while staying sharper than the 56px glass lens needs.
 */
export const MAX_SAMPLE_WIDTH = 340;
