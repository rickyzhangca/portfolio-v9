/**
 * One departure's trails: ms since its click and how far the fire races
 * past the slice, local px.
 */
export interface TripTrails {
  elapsed: number;
  length: number;
  /** Where they lie on the desk relative to the car now, local px. */
  shift: { x: number; y: number };
}

/** A box in local px, from the car's box's top-left. */
export interface TripBounds {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** What the trip shader draws this frame; see trip-shader.glsl. */
export interface TripFrame {
  /** Ms since the time machine landed; -1 when the car is not arriving. */
  arrival: number;
  /** What the canvas covers: the car's margin and the trails. */
  bounds: TripBounds;
  car: {
    /** Its motion blur; see `uBlur` in trip-shader.glsl. */
    blur: { reach: number; share: number };
    frost: number;
    /** The flash still on it as it lands, 0 to 1. */
    glare: number;
    offset: number;
    /** On the desk: it hides the trails under it. */
    standing: boolean;
  };
  /**
   * The car shows only between these x, local px: not past the slice it
   * went through, nor before the one it is coming out of.
   */
  clip: { from: number; to: number };
  /**
   * The light ahead's reaction to the motes slamming into it: kickX/kickY
   * (px recoil), surge (0-1 swell), and its pulse (its flicker with the
   * surge, about 1), which the room's light shares.
   */
  impact?: { kickX: number; kickY: number; pulse: number; surge: number };
  /**
   * The desk lamp lighting the steam, local px: where it stands over the
   * desk and how high; undefined for the room's daylight.
   */
  lamp?: { height: number; x: number; y: number };
  /**
   * The slice, or the ball of light that opens into it: where it stands,
   * local px, how far open (0-1), how grown the ball is (0-1), ms since it
   * snapped shut (-1 while open or for none), and how hot the car's cut
   * edge glows (0-1).
   */
  rift: { heat: number; open: number; orb: number; since: number; x: number };
  /** Canvas px per local px. */
  scale: number;
  /** How dark the landing's skid marks still are, 0 to 1. */
  skid: number;
  /** How hard the returned car's vents pour steam, and for how long, ms. */
  steam: { amount: number; since: number };
  time: number;
  /** Up to two departures' trails, newest first. */
  trails: readonly TripTrails[];
  vapour: number;
}

export interface TripGeometry {
  /** Where the front tyres sit, local px. */
  front: number;
  height: number;
  /** Where the rear tyres park, local px. */
  rear: number;
  /** Track rows, local px: far, near. */
  rows: readonly [number, number];
  width: number;
}

export interface TripRenderer {
  destroy: () => void;
  /**
   * Loads and decodes the landing's steam, once, and puts it on the GPU
   * when `upload` is true (now or once decoded); it shows once uploaded.
   */
  prepareSteam: (upload: boolean) => void;
  /**
   * Draws a frame into the bottom-left `bounds` of the canvas's backing
   * store and returns the backing store's size, device px, which may be
   * larger: the caller lays the canvas out to match.
   */
  render: (frame: TripFrame) => BackingSize;
  /**
   * Grows the backing store now to hold a frame this large, device px, so a
   * later frame does not reallocate it.
   */
  reserve: (width: number, height: number) => void;
}

export interface BackingSize {
  height: number;
  width: number;
}
