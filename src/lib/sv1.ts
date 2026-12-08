/**
 * SV-1, the desk's slide viewer, in 90° plan view, at true scale to its
 * slides: the body is only a little taller than a slide mount (its slot, in
 * the left side, takes one with a few px to spare), 2:1, and thick (a third
 * of its height). The left two thirds are one fully laminated black glass
 * panel, flush with the top, with the display beneath it; the right third is
 * bead-blasted aluminium (ID-9's) carrying the brightness and colour
 * temperature slots, the zoom and focus knobs and `SV-1`. The eject tab
 * stands proud of the top edge over the glass.
 *
 * The DOM card, the lifted viewer and the Blender bake
 * (`tools/blender/sv1-bake.py`) share these numbers. Units are the desk
 * card's untransformed CSS px; y runs down the screen.
 */

export const SV1_SIZE = { height: 112, width: 224 } as const;
/** Body height above the desk, for shadows. */
export const SV1_THICKNESS = 36;
export const SV1_RADIUS = 7;

/** The black glass panel, flush across the body's left two thirds. */
export const SV1_MODULE = { height: 112, width: 151, x: 0, y: 0 } as const;

/** The display under the glass. */
export const SV1_SCREEN = {
  height: 99,
  radius: 1.5,
  width: 138,
  x: 6.5,
  y: 6.5,
} as const;

/** A slider's travel along its slot, in px from the slot's left end. */
export interface Sv1Track {
  /** Slot centre line. */
  readonly y: number;
  readonly x0: number;
  readonly x1: number;
  /** Half the slot's width across. */
  readonly half: number;
}

const TRACK_X0 = 160.5;
const TRACK_X1 = 216;
export const SV1_TRACK_HALF = 2;
/** The bead rides this far in from each rounded end. */
export const SV1_THUMB_INSET = 2.8;
export const SV1_THUMB_RADIUS = 2.8;

export const SV1_BRIGHTNESS_TRACK: Sv1Track = {
  half: SV1_TRACK_HALF,
  x0: TRACK_X0,
  x1: TRACK_X1,
  y: 13.5,
};
export const SV1_TEMPERATURE_TRACK: Sv1Track = {
  half: SV1_TRACK_HALF,
  x0: TRACK_X0,
  x1: TRACK_X1,
  y: 25.5,
};
/** Engraved ticks below the colour temperature track, as 0..1 of travel. */
export const SV1_TEMPERATURE_TICKS = [0.2, 0.5, 0.8] as const;

/** A knob's centre on the top face. */
export interface Sv1Knob {
  readonly cx: number;
  readonly cy: number;
}

/** Pinch knobs: knurled cylinders standing proud of the top face. */
export const SV1_KNOB_RADIUS = 12;
export const SV1_KNOB_HEIGHT = 7;
/** The turned dish in the knob's top that carries its printed icon. */
export const SV1_KNOB_CAP = 6.5;
export const SV1_ZOOM_KNOB: Sv1Knob = { cx: 169, cy: 47 };
export const SV1_FOCUS_KNOB: Sv1Knob = { cx: 169, cy: 75 };

/** The eject tab, standing proud of the top edge. */
export const SV1_EJECT = { depth: 2.5, width: 21, x: 27 } as const;

/** Where the slot opens: the left side, behind the display. */
export const SV1_SLOT = { y0: 6.5, y1: 105.5 } as const;

/**
 * The frames the bake renders, in card px: the body plus a margin (the top
 * one holds the eject tab).
 */
export const SV1_BAKE_FRAME = {
  height: SV1_SIZE.height + 16,
  width: SV1_SIZE.width + 12,
  x: -6,
  y: -10,
} as const;

/** Slide mounts and glassine envelopes, as they lie on the desk. */
export const SLIDE_SIZE = 96;
export const SLIDE_RADIUS = 7;
/** The mount's window: a 35 mm frame, landscape. */
export const SLIDE_WINDOW = { height: 44, width: 66 } as const;
export const ENVELOPE_SIZE = { height: 116, width: 104 } as const;
/** Bake frames for the slide and the envelope: their size plus a margin. */
export const SLIDE_BAKE_MARGIN = 4;
export const ENVELOPE_BAKE_MARGIN = 4;

// --- Controls ---------------------------------------------------------------

/** Each slider's value, 0..1 along its travel. */
export const getSliderX = (track: Sv1Track, value: number) =>
  track.x0 +
  SV1_THUMB_INSET +
  (track.x1 - track.x0 - SV1_THUMB_INSET * 2) * Math.min(1, Math.max(0, value));

export const getSliderValue = (track: Sv1Track, x: number) =>
  Math.min(
    1,
    Math.max(
      0,
      (x - track.x0 - SV1_THUMB_INSET) /
        (track.x1 - track.x0 - SV1_THUMB_INSET * 2)
    )
  );

export interface Sv1Settings {
  /** Backlight, 0..1. */
  brightness: number;
  /** Colour temperature, 0 (warm) .. 1 (cool). */
  temperature: number;
  /** Optical zoom, 0 (fit) .. 1 (the most). */
  zoom: number;
  /** Focus, -1..1; 0 is sharp. */
  focus: number;
}

export const SV1_DEFAULT_SETTINGS: Sv1Settings = {
  brightness: 0.82,
  focus: 0,
  temperature: 0.5,
  zoom: 0,
};

/** The most the zoom knob magnifies. */
export const SV1_MAX_ZOOM = 2.6;
/** How far the knobs turn across their range, in degrees. */
export const SV1_KNOB_SWEEP = 270;
/** Blur at full defocus, in screen px of the lifted viewer. */
export const SV1_MAX_DEFOCUS_PX = 6;

/** Kelvin at each end of the colour temperature slider. */
export const SV1_KELVIN = { cool: 7200, warm: 2900 } as const;

export const getSv1Kelvin = (temperature: number) =>
  Math.round(
    SV1_KELVIN.warm + (SV1_KELVIN.cool - SV1_KELVIN.warm) * temperature
  );

export const getSv1Magnification = (zoom: number) =>
  1 + (SV1_MAX_ZOOM - 1) * Math.min(1, Math.max(0, zoom));

/** A knob's ring angle for a value in its range, in degrees. */
export const getKnobAngle = (value: number, min: number, max: number) =>
  ((value - min) / (max - min) - 0.5) * SV1_KNOB_SWEEP;
