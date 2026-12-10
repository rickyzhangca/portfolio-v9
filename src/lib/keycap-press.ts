/** Total duration of a tactile press stroke from rest to bottom-out, in seconds. */
export const KEYCAP_PRESS_DURATION_S = 0.055;

/** Total duration of a spring release from bottom-out back to rest, in seconds. */
export const KEYCAP_RELEASE_DURATION_S = 0.11;

/** Downward travel into the switch housing at full bottom-out, in local px. */
export const KEYCAP_PRESS_TRAVEL_PX = 1.1;

/** Share of magnetic hover lift compressed on press (keeps clicks crisp instead of plunging to 0). */
export const KEYCAP_LIFT_COMPRESS = 0.28;

/** Residual release envelope below which the cap snaps cleanly to 0. */
export const KEYCAP_PRESS_EPSILON = 0.003;

/** Tactile bump resistance shelf boundaries in normalized press time [0, 1]. */
const BUMP_START_U = 0.26;
const BUMP_END_U = 0.46;
const BUMP_ENTRY_TRAVEL = 0.28;
const BUMP_EXIT_TRAVEL = 0.34;

/** Slightly underdamped release spring parameters (one tiny ~5% micro-rebound). */
const RELEASE_OMEGA_N = 72;
const RELEASE_ZETA = 0.68;
const RELEASE_ALPHA = RELEASE_OMEGA_N * RELEASE_ZETA;
const RELEASE_OMEGA_D =
  RELEASE_OMEGA_N * Math.sqrt(1 - RELEASE_ZETA * RELEASE_ZETA);
const RELEASE_RATIO = RELEASE_ALPHA / RELEASE_OMEGA_D;
const RELEASE_ENVELOPE_SCALE = Math.hypot(1, RELEASE_RATIO);

export interface KeycapPressState {
  /** Elapsed time in the current press or release phase, in seconds. */
  phaseTime: number;
  /** Whether the keycap is currently held down. */
  pressed: boolean;
  /** True once the keycap has come to rest at 0 or fully bottomed out at 1. */
  settled: boolean;
  /** Travel value when the current phase began (for smooth mid-stroke reversal). */
  startTravel: number;
  /**
   * Normalized press displacement: 0 at rest, 1 at full bottom-out, with a
   * brief tiny negative overshoot (~-0.05) on top-out micro-rebound.
   */
  travel: number;
}

export interface KeycapPressGeometry {
  lift: number;
  press: number;
  thickness: number;
  topY: number;
}

export const createKeycapPressState = (): KeycapPressState => ({
  phaseTime: 0,
  pressed: false,
  settled: true,
  startTravel: 0,
  travel: 0,
});

/**
 * Tactile-bump press curve over normalized time `u` in [0, 1]:
 * brisk pre-travel into a brief resistance shelf around ~30% stroke,
 * followed by a snappy post-bump collapse to bottom-out at 1.
 */
export const sampleTactilePressCurve = (u: number): number => {
  if (!Number.isFinite(u) || u <= 0) {
    return 0;
  }
  if (u >= 1) {
    return 1;
  }
  if (u <= BUMP_START_U) {
    const t = u / BUMP_START_U;
    return BUMP_ENTRY_TRAVEL * (0.28 * t + 0.72 * (1 - (1 - t) ** 2));
  }
  if (u <= BUMP_END_U) {
    const t = (u - BUMP_START_U) / (BUMP_END_U - BUMP_START_U);
    return BUMP_ENTRY_TRAVEL + (BUMP_EXIT_TRAVEL - BUMP_ENTRY_TRAVEL) * t;
  }
  const t = (u - BUMP_END_U) / (1 - BUMP_END_U);
  return BUMP_EXIT_TRAVEL + (1 - BUMP_EXIT_TRAVEL) * (1 - (1 - t) ** 2.6);
};

/**
 * Underdamped release spring factor over `elapsedS` in [0, KEYCAP_RELEASE_DURATION_S]:
 * returns from 1 through 0 into one tiny micro-rebound (~-0.05) before settling to 0.
 */
export const sampleReleaseCurve = (elapsedS: number): number => {
  if (!Number.isFinite(elapsedS) || elapsedS <= 0) {
    return 1;
  }
  if (elapsedS >= KEYCAP_RELEASE_DURATION_S) {
    return 0;
  }
  const env = Math.exp(-RELEASE_ALPHA * elapsedS);
  const angle = RELEASE_OMEGA_D * elapsedS;
  return env * (Math.cos(angle) + RELEASE_RATIO * Math.sin(angle));
};

const safeElapsed = (elapsedS: number) =>
  Number.isFinite(elapsedS) && elapsedS > 0 ? elapsedS : 0;

/**
 * Advances a single keycap's mechanical press state by `elapsedS` seconds.
 * Returns the original state reference when already settled with no input change.
 */
export const stepKeycapPress = (
  state: KeycapPressState,
  pressed: boolean,
  elapsedS: number
): KeycapPressState => {
  const dt = safeElapsed(elapsedS);
  const changed = pressed !== state.pressed;

  if (!changed && state.settled) {
    return state;
  }

  const startTravel = changed ? state.travel : state.startTravel;
  const phaseTime = (changed ? 0 : state.phaseTime) + dt;

  if (pressed) {
    if (phaseTime >= KEYCAP_PRESS_DURATION_S - 1e-9) {
      return {
        phaseTime: KEYCAP_PRESS_DURATION_S,
        pressed: true,
        settled: true,
        startTravel,
        travel: 1,
      };
    }
    const curve = sampleTactilePressCurve(phaseTime / KEYCAP_PRESS_DURATION_S);
    return {
      phaseTime,
      pressed: true,
      settled: false,
      startTravel,
      travel: startTravel + (1 - startTravel) * curve,
    };
  }

  const envelope =
    Math.abs(startTravel) *
    Math.exp(-RELEASE_ALPHA * phaseTime) *
    RELEASE_ENVELOPE_SCALE;
  if (
    phaseTime >= KEYCAP_RELEASE_DURATION_S - 1e-9 ||
    envelope < KEYCAP_PRESS_EPSILON
  ) {
    return {
      phaseTime: KEYCAP_RELEASE_DURATION_S,
      pressed: false,
      settled: true,
      startTravel: 0,
      travel: 0,
    };
  }

  return {
    phaseTime,
    pressed: false,
    settled: false,
    startTravel,
    travel: startTravel * sampleReleaseCurve(phaseTime),
  };
};

/**
 * Applies normalized press travel to a keycap's oblique geometry:
 * compresses lift down toward the desk and sinks the top into the switch
 * housing while keeping the desk footprint anchored (`topY + thickness` constant).
 */
export const applyKeycapPress = (
  topY: number,
  thickness: number,
  lift: number,
  scale: number,
  travel: number
): KeycapPressGeometry => {
  if (travel === 0 || scale <= 0) {
    return { lift, press: 0, thickness, topY };
  }
  const press = Math.max(0, Math.min(1, travel));
  const sink = Math.min(
    press * KEYCAP_PRESS_TRAVEL_PX * scale,
    thickness * 0.16
  );
  const reboundLift = travel < 0 ? -travel * KEYCAP_PRESS_TRAVEL_PX * scale : 0;
  const compressedLift = Math.max(
    0,
    lift * (1 - KEYCAP_LIFT_COMPRESS * press) + reboundLift
  );

  return {
    lift: compressedLift,
    press,
    thickness: thickness - sink,
    topY: topY + sink,
  };
};
