import {
  type Camera,
  type Point,
  type Size,
  WINDOW_RADIUS_PX,
} from "@/lib/time-machine";
import {
  DEPTH_ZOOM_RANGE,
  LIFT_PX,
  LIFT_SCALE,
} from "./time-machine-constants";
import type { FrameEnv, FrameValues } from "./time-machine-frame-types";

export const computeFrameValues = (env: FrameEnv): FrameValues => {
  const {
    camera,
    depthLeftRef,
    depthRightRef,
    geometry,
    glassScene,
    lifts,
    pushFrom,
    reducedMotion,
    viewport,
  } = env;
  glassScene.viewport = viewport;
  const scale = camera.scale.get();
  const crop = Math.min(1, Math.max(0, camera.crop.get()));
  const push = camera.push.get();
  const view: Camera = { scale, x: camera.x.get(), y: camera.y.get() };
  const from = pushFrom.get();
  const radius = WINDOW_RADIUS_PX / scale;
  const opened = Math.min(1, Math.max(0, camera.open.get()));
  // The veils, rims and lift shadows belong to the timeline alone.
  const timelineLight = crop * (1 - opened);
  // The depth of field is the timeline's too: it clears as a window
  // opens or the canvas comes back, and stops filtering once clear.
  // Each layer fades itself: an opacity below 1 on their parent would
  // make it their backdrop root, so they would blur nothing until the
  // fade ended (Safari showed the blur a second late).
  const zoomed = Math.abs(scale / geometry.timelineScale - 1);
  const depthLight = timelineLight * Math.max(0, 1 - zoomed / DEPTH_ZOOM_RANGE);
  for (const side of [depthLeftRef.current, depthRightRef.current]) {
    if (side) {
      for (const layer of side.children) {
        (layer as HTMLElement).style.opacity = String(depthLight);
      }
      side.style.visibility = depthLight > 1e-3 ? "" : "hidden";
    }
  }
  const motionShare = reducedMotion ? 0 : 1;

  /** Window `index`'s lift, as a growth about its centre and a rise. */
  const getLift = (index: number, origin: Point, size: Size) => {
    const lift = lifts[index]?.get() ?? 0;
    const grow = 1 + LIFT_SCALE * lift * motionShare;
    const rise = LIFT_PX * lift * motionShare;
    const centre = {
      x: origin.x + size.width / 2,
      y: origin.y + size.height / 2,
    };
    return {
      grow,
      light: Math.min(1, Math.max(0, lift)),
      place: (point: Point): Point => ({
        x: centre.x + (point.x - centre.x) * grow,
        y: centre.y + (point.y - centre.y) * grow - rise,
      }),
    };
  };
  return {
    crop,
    from,
    getLift,
    motionShare,
    opened,
    push,
    radius,
    scale,
    timelineLight,
    view,
  };
};
