import {
  CAPTION_CLEAR_BUFFER_S,
  FLIGHT_BASE_DELAY_S,
  FLIGHT_LEAD,
  FLIGHT_STAGGER_S,
  MAX_FLIGHT_STAGGER_S,
  MAX_RETURN_STAGGER_S,
  type SpringConfig,
  type StackFlight,
  type StackFlightPath,
} from "./animation-stack-constants";

/**
 * Seconds a spring released from rest needs to cover `fraction` of its
 * distance, found by stepping the damped oscillator.
 */
export const getSpringCrossingTime = (
  { damping, mass, stiffness }: SpringConfig,
  fraction: number
) => {
  if (fraction <= 0) {
    return 0;
  }
  const dt = 0.001;
  let position = 0;
  let velocity = 0;
  for (let step = 0; step < 2000; step += 1) {
    const force = -stiffness * (position - 1) - damping * velocity;
    velocity += (force / mass) * dt;
    position += velocity * dt;
    if (position >= fraction) {
      return (step + 1) * dt;
    }
  }
  return 2;
};

export const getStackFlightDelay = (
  index: number,
  count: number,
  flight: StackFlight
) => {
  const order = flight === "out" ? index : count - 1 - index;
  const step = Math.min(
    FLIGHT_STAGGER_S,
    (flight === "out" ? MAX_FLIGHT_STAGGER_S : MAX_RETURN_STAGGER_S) /
      Math.max(count - 1, 1)
  );
  return FLIGHT_BASE_DELAY_S + order * step;
};

export const getOpenClearTime = (path: StackFlightPath) => {
  const travelX = Math.abs(path.to.x - path.from.x);
  if (travelX <= 0) {
    return 0;
  }
  const fraction = Math.min(
    0.92,
    Math.max(0.15, (path.coverWidth - path.from.x) / travelX)
  );
  return getSpringCrossingTime(FLIGHT_LEAD, fraction);
};

/**
 * Seconds after opening starts when a card's caption should fade in: right as
 * that card clears the folder's right edge, so captions never peek beneath the
 * closed bottom wall of the cover.
 */
export const getStackCaptionDelay = (
  index: number,
  count: number,
  path: StackFlightPath
) =>
  getStackFlightDelay(index, count, "out") +
  getOpenClearTime(path) +
  CAPTION_CLEAR_BUFFER_S;
