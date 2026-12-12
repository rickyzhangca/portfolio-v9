import { wakeLamp } from "./desk-lamp";
import { LAMP_DRAGGING_ATTRIBUTE, readCasterOpacity } from "./desk-lamp-caster";
import type {
  RegisteredCasterMotion,
  ShadowFrame,
} from "./desk-lamp-shadow-types";
import {
  DEFAULT_GLASS_CAUSTIC,
  getRegisteredDeskCasters,
  parseCausticColor,
  readItemZIndex,
  setLiveCasterHeight,
} from "./desk-proxies";
import {
  getShadowDepth,
  isLampVisible,
  screenBounds,
  screenLinear,
} from "./lamp-shadows";

/** Collect self-lit 3D cards into the same snapshot as DOM casters. */
export const collectRegisteredCasters = (
  frame: ShadowFrame,
  registeredMotion: Map<HTMLElement, RegisteredCasterMotion>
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
    intensity,
    isSyncOnly,
    metadataVersion,
    planeActive,
    proxies,
  } = frame;
  for (const [element, readState] of getRegisteredDeskCasters()) {
    const caster = readState();
    if (!caster || cameraScale === 0) {
      continue;
    }
    const rect = screenBounds(element, cache);
    if (!isLampVisible(rect, casterMargin)) {
      continue;
    }
    const linear = screenLinear(element, cache);
    const scaleX = Math.hypot(linear.a, linear.b);
    const scaleY = Math.hypot(linear.c, linear.d);
    const screenScale = Math.sqrt(
      Math.abs(linear.a * linear.d - linear.b * linear.c)
    );
    if (
      !(
        element.offsetWidth &&
        element.offsetHeight &&
        scaleX > 1e-4 &&
        scaleY > 1e-4
      )
    ) {
      continue;
    }
    let motion = registeredMotion.get(element);
    if (!motion) {
      motion = {
        dragLift: 0,
        isDragged: element.closest(`[${LAMP_DRAGGING_ATTRIBUTE}]`) !== null,
        itemRoot: element.closest(".canvas-entrance-item"),
        metadataVersion,
        position: null,
        speed: 0,
      };
      registeredMotion.set(element, motion);
    } else if (motion.metadataVersion !== metadataVersion) {
      motion.itemRoot = element.closest(".canvas-entrance-item");
      motion.isDragged =
        element.closest(`[${LAMP_DRAGGING_ATTRIBUTE}]`) !== null;
      motion.metadataVersion = metadataVersion;
    }
    const { isDragged, itemRoot } = motion;
    const itemZ = readItemZIndex(itemRoot);
    const aboveDof = dofBackdrop !== null && itemZ > dofZ;
    const opacity = readCasterOpacity(element, itemRoot, cache.styles);
    if (opacity <= 0.005) {
      continue;
    }
    const insetX = (caster.insetX ?? 0) * scaleX;
    const insetY = (caster.insetY ?? 0) * scaleY;
    const halfW = Math.max(1, (element.offsetWidth * scaleX) / 2 - insetX);
    const halfH = Math.max(1, (element.offsetHeight * scaleY) / 2 - insetY);
    const restZ = caster.restZ ?? caster.topZ;
    const dragTarget = isDragged ? 28 : 0;
    const pos = {
      x: (rect.left + rect.width / 2 - cameraOrigin.left) / cameraScale,
      y: (rect.top + rect.height / 2 - cameraOrigin.top) / cameraScale,
    };
    const instantSpeed =
      !isSyncOnly && motion.position
        ? Math.hypot(pos.x - motion.position.x, pos.y - motion.position.y) /
          elapsed
        : motion.speed;
    motion.position = pos;
    motion.speed += (instantSpeed - motion.speed) * follow;
    motion.dragLift += (dragTarget - motion.dragLift) * follow;
    if (
      isDragged ||
      Math.abs(dragTarget - motion.dragLift) > 0.05 ||
      motion.speed > 0.1
    ) {
      wakeLamp();
    } else {
      motion.dragLift = dragTarget;
      motion.speed = 0;
    }
    const { dragLift } = motion;
    setLiveCasterHeight(element, caster.topZ + dragLift);
    const casterCaustic =
      parseCausticColor(caster.caustic) ??
      (caster.glass ? DEFAULT_GLASS_CAUSTIC : null);
    proxies.push({
      bottomZ: (caster.bottomZ + dragLift) * screenScale,
      causticB: casterCaustic?.[2],
      causticG: casterCaustic?.[1],
      causticR: casterCaustic?.[0],
      cosA: linear.a / scaleX,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      depth: getShadowDepth(caster.depth ?? 1, intensity),
      element,
      extraLift: Math.max(0, caster.topZ + dragLift - restZ) * screenScale,
      glass: caster.glass ?? false,
      halfH,
      halfW,
      itemRoot,
      opacity,
      planeOwned: planeActive && caster.planeOwned && !aboveDof,
      radius: caster.radius * screenScale,
      shape: caster.shape,
      sinA: linear.b / scaleX,
      topZ: (caster.topZ + dragLift) * screenScale,
      zIndex: itemZ,
    });
  }
};
