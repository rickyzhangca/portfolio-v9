export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewportSize {
  readonly height: number;
  readonly width: number;
}

/** Full 3D pose in viewport screen space (origin top-left, +z toward camera). */
export interface FlightFramePose {
  /** Body opacity (0..1); fades softly into/out of cloud mist. */
  readonly opacity: number;
  /** Nose-up pitch in radians around local Y. */
  readonly pitch: number;
  /** Aerodynamic bank in radians around local X (positive banks right wing down). */
  readonly roll: number;
  /** Desk shadow opacity multiplier (0..1) while near the desk. */
  readonly shadowOpacity: number;
  /** Screen X (CSS px) of the plane's center. */
  readonly x: number;
  /** Screen Y (CSS px) of the plane's center. */
  readonly y: number;
  /** Heading angle in radians in screen XY (0 = +x right, negative = up-right). */
  readonly yaw: number;
  /** Altitude above the z = 0 desk in CSS px (+z approaches the camera). */
  readonly z: number;
}

/** Resting / hover / press pose in the plane's own local card frame. */
export interface LocalPlanePose {
  readonly glide: number;
  readonly lift: number;
  readonly opacity: number;
  readonly pitch: number;
  readonly roll: number;
  readonly shadowOpacity: number;
}

export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];
