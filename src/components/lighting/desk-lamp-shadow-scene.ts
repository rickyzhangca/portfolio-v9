import { getFrameTransformCache } from "./desk-lamp";
import {
  type CasterState,
  LAMP_DRAGGING_ATTRIBUTE,
  LAMP_STACK_CARD_ATTRIBUTE,
} from "./desk-lamp-caster";
import type { RegisteredCasterMotion } from "./desk-lamp-shadow-types";
import { type DeskProxiesCamera, LAMP_CAUSTIC_ATTRIBUTE } from "./desk-proxies";
import {
  LAMP_CONTACT_ATTRIBUTE,
  LAMP_CUSTOM_SHADOW_ATTRIBUTE,
  LAMP_DEPTH_ATTRIBUTE,
  LAMP_GLASS_ATTRIBUTE,
  LAMP_SHADOW_ATTRIBUTE,
  LAMP_SHAPE_ATTRIBUTE,
  LAMP_TUCKED_ATTRIBUTE,
  screenBounds,
  screenLinear,
} from "./lamp-shadows";
import { setClaimedLampShadow } from "./lit-shadow";

const DOF_BACKDROP_ATTRIBUTE = "data-dof-backdrop";
const DOM_OBSERVER_ATTRIBUTES = [
  LAMP_SHADOW_ATTRIBUTE,
  LAMP_TUCKED_ATTRIBUTE,
  LAMP_STACK_CARD_ATTRIBUTE,
  LAMP_GLASS_ATTRIBUTE,
  LAMP_CAUSTIC_ATTRIBUTE,
  LAMP_DEPTH_ATTRIBUTE,
  LAMP_CUSTOM_SHADOW_ATTRIBUTE,
  LAMP_SHAPE_ATTRIBUTE,
  LAMP_CONTACT_ATTRIBUTE,
  LAMP_DRAGGING_ATTRIBUTE,
  DOF_BACKDROP_ATTRIBUTE,
];

export const restoreCaster = (element: HTMLElement, state: CasterState) => {
  element.style.filter = state.filter;
  if (state.appliedContact) {
    element.style.boxShadow = state.boxShadow;
  }
  element.style.transition = state.transition;
  element.style.willChange = state.willChange;
};

/** Owns cached scene discovery and metadata generations for one room mount. */
export const watchShadowScene = (
  onCameraTransform: (
    scale: number,
    origin: { left: number; top: number }
  ) => void
) => {
  const states = new Map<HTMLElement, CasterState>();
  const registeredMotion = new Map<HTMLElement, RegisteredCasterMotion>();
  let domDirty = true;
  let metadataVersion = 0;
  let cachedCasters: HTMLElement[] = [];
  let cachedCamera: Element | null = null;
  let cachedDofBackdrop: HTMLElement | null = null;
  const observer = new MutationObserver(() => {
    domDirty = true;
  });
  if (document.body) {
    observer.observe(document.body, {
      attributeFilter: DOM_OBSERVER_ATTRIBUTES,
      attributes: true,
      childList: true,
      subtree: true,
    });
  }
  const readCamera = () => {
    const cache = getFrameTransformCache();
    if (!cachedCamera?.isConnected) {
      cachedCamera = document.querySelector(".react-transform-component");
    }
    const cameraElement = cachedCamera;
    const cameraLinear = screenLinear(cameraElement, cache);
    const cameraScale = Math.sqrt(
      Math.abs(
        cameraLinear.a * cameraLinear.d - cameraLinear.b * cameraLinear.c
      )
    );
    const cameraOrigin = cameraElement
      ? screenBounds(cameraElement, cache)
      : { left: 0, top: 0 };
    const camera: DeskProxiesCamera = {
      left: cameraOrigin.left,
      scale: cameraScale || 1,
      top: cameraOrigin.top,
    };
    onCameraTransform(camera.scale, { left: camera.left, top: camera.top });
    return { camera, cameraOrigin, cameraScale };
  };
  const refresh = () => {
    if (observer.takeRecords().length > 0) {
      domDirty = true;
    }
    const removed: [HTMLElement, CasterState][] = [];
    if (domDirty) {
      domDirty = false;
      metadataVersion += 1;
      cachedCasters = [
        ...document.querySelectorAll<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`),
      ];
      let topBackdrop: HTMLElement | null = null;
      let topBackdropZ = Number.NEGATIVE_INFINITY;
      for (const backdrop of document.querySelectorAll<HTMLElement>(
        `[${DOF_BACKDROP_ATTRIBUTE}]`
      )) {
        const z = Number(backdrop.style.zIndex) || 0;
        if (z >= topBackdropZ) {
          topBackdrop = backdrop;
          topBackdropZ = z;
        }
      }
      cachedDofBackdrop = topBackdrop;
      if (states.size > 0) {
        const present = new Set(cachedCasters);
        for (const [element, state] of states) {
          if (!present.has(element)) {
            removed.push([element, state]);
            states.delete(element);
            setClaimedLampShadow(element, null, false);
          }
        }
      }
      if (registeredMotion.size > 0) {
        for (const element of registeredMotion.keys()) {
          if (!element.isConnected) {
            registeredMotion.delete(element);
          }
        }
      }
    }
    return {
      casters: cachedCasters,
      dofBackdrop: cachedDofBackdrop,
      metadataVersion,
      removed,
    };
  };
  const dispose = () => {
    for (const [element, state] of states) {
      restoreCaster(element, state);
      setClaimedLampShadow(element, null, false);
    }
    states.clear();
    registeredMotion.clear();
  };
  return {
    disconnect: () => observer.disconnect(),
    dispose,
    readCamera,
    refresh,
    registeredMotion,
    states,
  };
};
