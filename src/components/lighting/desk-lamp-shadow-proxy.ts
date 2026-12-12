import type { Linear2D } from "@/lib/lamp-shadow";
import { type CasterState, cachedCornerRadius } from "./desk-lamp-caster";
import type { ShadowFrame } from "./desk-lamp-shadow-types";
import { setLiveCasterHeight } from "./desk-proxies";
import { getShadowDepth } from "./lamp-shadows";

interface ProxyInput {
  aboveDof: boolean;
  element: HTMLElement;
  frame: ShadowFrame;
  isPlaneOwned: boolean;
  itemZ: number;
  linear: Linear2D;
  opacity: number;
  rect: DOMRect;
  scaleX: number;
  scaleY: number;
  screenScale: number;
  state: CasterState;
}

export const collectCasterProxy = ({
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
}: ProxyInput) => {
  const { cameraScale, dofMix, intensity, planeActive, proxies } = frame;
  const {
    caustic,
    depth,
    height,
    isCustomShadow,
    isGlass,
    isTucked,
    itemRoot,
    shape,
  } = state;
  const planeFade = aboveDof && planeActive && !isCustomShadow ? 1 - dofMix : 0;
  const thickness = shape === "folder" ? 3 : 0.8;
  setLiveCasterHeight(element, state.lift + thickness);
  if (
    !(
      !(isCustomShadow || isTucked) &&
      opacity > 0.005 &&
      element.offsetWidth > 0 &&
      element.offsetHeight > 0 &&
      scaleX > 1e-4 &&
      scaleY > 1e-4
    )
  ) {
    return;
  }
  const radius = cachedCornerRadius(element, shape) * screenScale;
  proxies.push({
    bottomZ: state.lift * cameraScale,
    causticB: caustic?.[2],
    causticG: caustic?.[1],
    causticR: caustic?.[0],
    cosA: linear.a / scaleX,
    cx: rect.left + rect.width / 2,
    cy: rect.top + rect.height / 2,
    depth: getShadowDepth(depth, intensity),
    element,
    extraLift: Math.max(0, state.lift - height) * cameraScale,
    glass: isGlass,
    halfH: (element.offsetHeight * scaleY) / 2,
    halfW: (element.offsetWidth * scaleX) / 2,
    itemRoot,
    opacity,
    planeOwned: isPlaneOwned,
    radius,
    shape,
    sinA: linear.b / scaleX,
    topZ: (state.lift + thickness) * cameraScale,
    zIndex: itemZ,
  });
  if (planeFade > 0.005) {
    const own = proxies.at(-1);
    if (own) {
      proxies.push({
        ...own,
        opacity: opacity * planeFade,
        planeOnly: true,
        planeOwned: true,
      });
    }
  }
};
