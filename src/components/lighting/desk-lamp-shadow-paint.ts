import {
  contactBoxShadow,
  type Linear2D,
  lampBoxShadow,
  lampShadowFilter,
  projectLampShadow,
} from "@/lib/lamp-shadow";
import { isLampSceneHidden } from "./desk-lamp";
import { type CasterState, isFilterCurrent } from "./desk-lamp-caster";
import type { ShadowFrame, ShadowWrites } from "./desk-lamp-shadow-types";
import { getShadowDepth, hasOwnTransform } from "./lamp-shadows";
import { getLampShadowClaim, setClaimedLampShadow } from "./lit-shadow";

const RESTING_LIFT = 0.5;
const BOXED_SHADOW_SPEED = 120;
const FILTERED_SHADOW_SPEED = 30;
const BOXED_SHADOW_STEP = 3;
const BOXED_OPACITY_STEP = 0.03;

interface PaintInput {
  aboveDof: boolean;
  element: HTMLElement;
  frame: ShadowFrame;
  isPlaneOwned: boolean;
  linear: Linear2D;
  opacity: number;
  rect: DOMRect;
  screenScale: number;
  speed: number;
  state: CasterState;
  writes: ShadowWrites;
}

/** Queue DOM shadow writes after the full frame has finished reading. */
export const paintCasterShadow = ({
  aboveDof,
  element,
  frame,
  isPlaneOwned,
  linear,
  opacity,
  rect,
  screenScale,
  speed,
  state,
  writes,
}: PaintInput) => {
  const { height, depth, isRounded, isTucked } = state;
  const {
    cache,
    cameraScale,
    dofMix,
    heightPx,
    intensity,
    lamp,
    nocturneMix,
    planeActive,
  } = frame;
  const { contacts, filters } = writes;
  if (isPlaneOwned || isTucked || opacity <= 0.005) {
    setClaimedLampShadow(element, null, isPlaneOwned);
    state.filteredShadow = null;
    state.boxed = false;
    state.boxedShadow = null;
    if (state.applied !== "none") {
      state.applied = "none";
      filters.push([element, "none"]);
    }
    if (state.appliedContact !== "none" && isRounded) {
      state.appliedContact = "none";
      contacts.push([element, "none"]);
    }
    return;
  }
  const shadow = projectLampShadow({
    center: {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    },
    lamp,
    lampHeight: heightPx,
    lift: state.lift * cameraScale,
    linear,
    nocturne: nocturneMix,
    rest: height * cameraScale,
  });
  if (!shadow) {
    setClaimedLampShadow(element, null, false);
    return;
  }
  const cast = {
    ...shadow,
    opacity:
      shadow.opacity *
      getShadowDepth(depth, intensity) *
      opacity *
      (aboveDof && planeActive ? dofMix : 1),
  };
  const claim = getLampShadowClaim(element);
  const isResting = state.lift <= height + RESTING_LIFT;
  const isCanvasShadow =
    claim?.ready === true &&
    (claim.inside ? isResting : !hasOwnTransform(element, cache));
  if (claim) {
    setClaimedLampShadow(
      element,
      isCanvasShadow || (!claim.ready && isResting) ? cast : null,
      false
    );
  }
  state.boxed =
    !isCanvasShadow &&
    isRounded &&
    Math.max(speed, state.speed) >
      (state.boxed ? FILTERED_SHADOW_SPEED : BOXED_SHADOW_SPEED);
  if (state.boxed || isCanvasShadow) {
    state.filteredShadow = null;
  } else if (
    isLampSceneHidden() ||
    !isFilterCurrent(cast, state.filteredShadow, screenScale)
  ) {
    state.filteredShadow = cast;
  }
  const written = state.filteredShadow;
  const filter = written ? lampShadowFilter(written) : "none";
  if (state.applied !== filter) {
    state.applied = filter;
    filters.push([element, filter]);
  }
  if (!state.boxed) {
    state.boxedShadow = null;
  }
  const boxed = state.boxedShadow;
  const holdBoxed =
    boxed !== null &&
    Math.max(
      Math.abs(cast.x - boxed.x),
      Math.abs(cast.y - boxed.y),
      Math.abs(cast.blur - boxed.blur)
    ) < BOXED_SHADOW_STEP &&
    Math.abs(cast.opacity - boxed.opacity) < BOXED_OPACITY_STEP;
  if (isRounded && !holdBoxed) {
    if (state.boxed) {
      state.boxedShadow = cast;
    }
    const contact = state.boxed
      ? `${lampBoxShadow(cast)}, ${contactBoxShadow(shadow)}`
      : contactBoxShadow(shadow);
    if (state.appliedContact !== contact) {
      state.appliedContact = contact;
      contacts.push([element, contact]);
    }
  }
};
