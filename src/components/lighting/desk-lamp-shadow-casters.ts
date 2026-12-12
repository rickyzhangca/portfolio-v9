import { wakeLamp } from "./desk-lamp";
import {
  type CasterState,
  promotedWillChange,
  readCasterMetadata,
  readCasterOpacity,
  stackEmergence,
} from "./desk-lamp-caster";
import { paintCasterShadow } from "./desk-lamp-shadow-paint";
import { collectCasterProxy } from "./desk-lamp-shadow-proxy";
import type { ShadowFrame, ShadowWrites } from "./desk-lamp-shadow-types";
import { readItemZIndex } from "./desk-proxies";
import { isLampVisible, screenBounds, screenLinear } from "./lamp-shadows";
import { setClaimedLampShadow } from "./lit-shadow";

const FLIGHT_LIFT_PER_SPEED = 0.008;
const MAX_FLIGHT_LIFT = 18;

export const collectDomCasters = (
  frame: ShadowFrame,
  casters: HTMLElement[],
  states: Map<HTMLElement, CasterState>,
  writes: ShadowWrites
) => {
  const {
    cache,
    cameraOrigin,
    cameraScale,
    casterMargin,
    dofBackdrop,
    dofZ,
    elapsed,
    follow,
    isSyncOnly,
    metadataVersion,
    planeActive,
  } = frame;
  for (const element of casters) {
    let state = states.get(element);
    const rect = screenBounds(element, cache);
    if (cameraScale === 0 || !isLampVisible(rect, casterMargin)) {
      if (state) {
        if (state.metadataVersion !== metadataVersion) {
          Object.assign(state, readCasterMetadata(element));
          state.metadataVersion = metadataVersion;
        }
        state.position = null;
        state.speed = 0;
        state.lift = state.height;
      }
      setClaimedLampShadow(element, null, false);
      continue;
    }
    if (!state) {
      const metadata = readCasterMetadata(element);
      state = {
        ...metadata,
        applied: "",
        appliedContact: "",
        boxed: false,
        boxedShadow: null,
        boxShadow: element.style.boxShadow,
        filter: element.style.filter,
        filteredShadow: null,
        lift: metadata.height,
        metadataVersion,
        position: null,
        speed: 0,
        transition: element.style.transition,
        willChange: element.style.willChange,
      };
      states.set(element, state);
      writes.added.push([element, promotedWillChange(element)]);
    } else if (state.metadataVersion !== metadataVersion) {
      Object.assign(state, readCasterMetadata(element));
      state.metadataVersion = metadataVersion;
    }
    const {
      height,
      isCustomShadow,
      isDragged,
      isRounded,
      isStackCard,
      itemRoot,
      stackCover,
    } = state;
    const position = {
      x: (rect.left + rect.width / 2 - cameraOrigin.left) / cameraScale,
      y: (rect.top + rect.height / 2 - cameraOrigin.top) / cameraScale,
    };
    const speed =
      !isSyncOnly && state.position
        ? Math.hypot(
            position.x - state.position.x,
            position.y - state.position.y
          ) / elapsed
        : state.speed;
    state.position = position;
    state.speed += (speed - state.speed) * follow;
    const itemZ = readItemZIndex(itemRoot);
    const aboveDof = dofBackdrop !== null && itemZ > dofZ;
    const baseHeight = isDragged ? Math.max(height, 28) : height;
    const flightLift =
      isDragged || (aboveDof && (isRounded || isCustomShadow))
        ? Math.min(state.speed * FLIGHT_LIFT_PER_SPEED, MAX_FLIGHT_LIFT)
        : 0;
    const targetLift = baseHeight + flightLift;
    state.lift += (targetLift - state.lift) * follow;
    if (
      isDragged ||
      Math.abs(targetLift - state.lift) > 0.01 ||
      state.speed > 0.1
    ) {
      wakeLamp();
    } else {
      state.lift = targetLift;
      state.speed = 0;
    }
    const linear = screenLinear(element, cache);
    const scaleX = Math.hypot(linear.a, linear.b);
    const scaleY = Math.hypot(linear.c, linear.d);
    const screenScale = Math.sqrt(
      Math.abs(linear.a * linear.d - linear.b * linear.c)
    );
    let opacity = readCasterOpacity(element, itemRoot, cache.styles);
    if (isStackCard && stackCover?.isConnected && opacity > 0.005) {
      opacity *= stackEmergence(
        rect,
        screenBounds(stackCover, cache),
        cameraScale
      );
    }
    const isPlaneOwned = planeActive && !aboveDof && !isCustomShadow;
    collectCasterProxy({
      aboveDof,
      element,
      frame,
      isPlaneOwned,
      itemZ,
      linear,
      opacity,
      rect,
      scaleX,
      scaleY,
      screenScale,
      state,
    });
    paintCasterShadow({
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
    });
  }
};
