import {
  BAG_WIDTH,
  BAG_POCKET,
  SLIDE_FRICTION,
  SPIN_FRICTION,
  HOME_STIFFNESS,
  ENTER_STIFFNESS,
  ENTER_DAMPING,
  LEAVE_ACCELERATION,
  REAL_TIME_MAX_STEP_S,
  STATIC_FRICTION_ACCELERATION,
  INERTIA_COUPLING,
  REST_SPEED,
  PILE_LIFT_STIFFNESS,
  PILE_LIFT_DAMPING,
  CONFINE_PASSES,
} from "./swag-bag-constants";
import type { BagSticker } from "./swag-bag-types";
import { cornersOf, confineSticker } from "./swag-bag-confine";

/** A frame's real duration, for timers kept in step with the DOM's. */
export const toRealStep = (realDt: number, solverDt: number) =>
  Math.min(Math.max(realDt, solverDt), REAL_TIME_MAX_STEP_S);

export const stepBagSticker = (
  sticker: BagSticker,
  solverDt: number,
  accelerationX: number,
  accelerationY: number,
  pileLift: number,
  pileLiftTarget: number,
  restYOf: (sticker: BagSticker) => number,
  realDt = solverDt
) => {
  if (sticker.phase === "out") {
    return false;
  }
  const realStep = toRealStep(realDt, solverDt);
  // The entering spring is too stiff for long steps; its delay is not.
  const dt = sticker.phase === "leaving" ? realStep : solverDt;
  if (sticker.delay > 0) {
    sticker.delay = Math.max(0, sticker.delay - realStep);
    return sticker.phase === "entering" && sticker.delay === 0;
  }
  const before = sticker.x + sticker.y + sticker.angle * 40;
  if (sticker.phase === "leaving") {
    sticker.vy -= LEAVE_ACCELERATION * dt;
    // Out through the zip, toward the middle.
    sticker.vx += (BAG_WIDTH / 2 - sticker.x) * 6 * dt;
    sticker.va *= Math.exp(-dt * SPIN_FRICTION);
    sticker.x += sticker.vx * dt;
    sticker.y += sticker.vy * dt;
    sticker.angle += sticker.va * dt;
    // Gone under the foil above the window, on its way out of the zip.
    if (sticker.y + sticker.halfHeight < BAG_POCKET.top) {
      sticker.phase = "out";
      sticker.vx = 0;
      sticker.vy = 0;
      sticker.va = 0;
    }
    return true;
  }
  const isLifting =
    sticker.phase === "in" && (pileLift > 0 || pileLiftTarget > 0);
  let stiffness = HOME_STIFFNESS;
  let friction = SLIDE_FRICTION;
  if (sticker.phase === "entering") {
    stiffness = ENTER_STIFFNESS;
    friction = ENTER_DAMPING;
  } else if (isLifting) {
    stiffness = PILE_LIFT_STIFFNESS;
    friction = PILE_LIFT_DAMPING;
  }
  const restY = sticker.phase === "in" ? restYOf(sticker) : sticker.home.y;
  let ax = (sticker.home.x - sticker.x) * stiffness;
  let ay = (restY - sticker.y) * stiffness;
  if (sticker.phase === "in") {
    // A flung bag slides the pile once it beats the stickers' grip.
    const magnitude = Math.hypot(accelerationX, accelerationY);
    if (magnitude > STATIC_FRICTION_ACCELERATION) {
      const scale =
        ((magnitude - STATIC_FRICTION_ACCELERATION) / magnitude) *
        INERTIA_COUPLING;
      ax -= accelerationX * scale;
      ay -= accelerationY * scale;
    }
  }
  sticker.vx = (sticker.vx + ax * dt) * Math.exp(-dt * friction);
  sticker.vy = (sticker.vy + ay * dt) * Math.exp(-dt * friction);
  sticker.va =
    (sticker.va + (sticker.home.angle - sticker.angle) * stiffness * dt) *
    Math.exp(-dt * (friction + SPIN_FRICTION));
  sticker.x += sticker.vx * dt;
  sticker.y += sticker.vy * dt;
  sticker.angle += sticker.va * dt;
  const isBelowMouth = sticker.y - sticker.halfHeight > BAG_POCKET.top;
  // A packed sticker keeps below the zip, unless it is drawn out of it or
  // on its way back in.
  const keepsInside =
    sticker.phase === "in" &&
    restY - sticker.halfHeight * 1.2 > BAG_POCKET.top &&
    Math.min(...cornersOf(sticker).map((corner) => corner.y)) >
      BAG_POCKET.top - 0.5;
  // A few passes: a hard fling can push a corner well into a seal.
  for (let pass = 0; pass < CONFINE_PASSES; pass += 1) {
    if (
      !confineSticker(
        sticker,
        sticker.phase === "in" ? keepsInside : isBelowMouth
      )
    ) {
      break;
    }
  }
  if (
    sticker.phase === "entering" &&
    Math.hypot(sticker.x - sticker.home.x, sticker.y - sticker.home.y) < 0.6 &&
    Math.hypot(sticker.vx, sticker.vy) < 6
  ) {
    sticker.phase = "in";
  }
  if (
    Math.hypot(sticker.vx, sticker.vy) < REST_SPEED &&
    Math.abs(sticker.va) < 0.01 &&
    Math.abs(sticker.home.x - sticker.x) < 0.05 &&
    Math.abs(restY - sticker.y) < 0.05
  ) {
    sticker.vx = 0;
    sticker.vy = 0;
    sticker.va = 0;
  }
  return Math.abs(sticker.x + sticker.y + sticker.angle * 40 - before) > 1e-3;
};
