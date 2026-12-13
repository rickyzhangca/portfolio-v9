import { clampMossCamera, getBaseMossScale } from "@/lib/moss-floor";
import {
  getMossScreenPlacement,
  MOSS_SCREEN_TEXT_PX,
} from "@/lib/moss-screen-layout";
import type { MossWorldRefs } from "./moss-world-refs";

/**
 * Lays the DOM screen layer (title and blurb) over the iPad screen for the
 * current camera and flight pose, as the renderer draws it this frame.
 */
export const syncMossScreenLayer = (
  refs: MossWorldRefs,
  vw: number,
  vh: number,
  reduced: boolean
) => {
  const el = refs.screenRef.current;
  if (!el) {
    return;
  }
  // Without a renderer (the DOM fallback) there is no flight: the screen rests.
  const tr = refs.rendererRef.current ? refs.transitionStateRef.current : null;
  const { scale, x, y } = getMossScreenPlacement(
    refs.currentCameraRef.current,
    vw,
    vh,
    tr && {
      offsetX: reduced ? 0 : (tr.ipadOffsetX ?? 0),
      offsetY: reduced ? 0 : (tr.ipadOffsetY ?? 0),
      scale: tr.ipadScale,
    }
  );
  const transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(5)})`;
  if (el.style.transform !== transform) {
    el.style.transform = transform;
  }
};

/**
 * Re-clamps the camera to a resized viewport and re-places the screen layer.
 * The layer's text is set so that at rest it reads at 14px;
 * zooming then magnifies it with the iPad.
 */
export const resizeMossScreenLayer = (
  refs: MossWorldRefs,
  vw: number,
  vh: number,
  reduced: boolean
) => {
  refs.currentCameraRef.current = clampMossCamera(
    refs.currentCameraRef.current,
    vw,
    vh
  );
  const el = refs.screenRef.current;
  if (el) {
    const bodyPx = MOSS_SCREEN_TEXT_PX / getBaseMossScale(vw, vh);
    el.style.setProperty("--moss-body", `${bodyPx.toFixed(3)}px`);
  }
  syncMossScreenLayer(refs, vw, vh, reduced);
};
