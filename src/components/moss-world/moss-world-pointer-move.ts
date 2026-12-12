import {
  panMossCameraByScreenDelta,
  viewportToWorld,
  zoomMossCameraAtPoint,
} from "@/lib/moss-floor";
import { clamp, getViewportSize } from "./moss-world-environment";
import {
  DRAG_THRESHOLD_PX,
  type MossInputOptions,
} from "./moss-world-input-types";

export const handleMossPointerMove = (
  {
    hitTestScreenPoint,
    refs,
    setIsDragging,
    setIsHoveringScreen,
    wakeLoop,
  }: MossInputOptions,
  event: globalThis.PointerEvent
) => {
  const { height: vh, width: vw } = getViewportSize();
  refs.pointerTargetRef.current = {
    x: clamp((event.clientX / vw) * 2 - 1, -1, 1),
    y: clamp((event.clientY / vh) * 2 - 1, -1, 1),
  };
  wakeLoop();
  const pointers = refs.activePointersRef.current;
  const prev = pointers.get(event.pointerId);
  if (prev && pointers.size >= 2) {
    const entries = Array.from(pointers.entries());
    const [idA, ptA] = entries[0];
    const [idB, ptB] = entries[1];
    const oldMidX = (ptA.x + ptB.x) / 2;
    const oldMidY = (ptA.y + ptB.y) / 2;
    const oldDist = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const nextA =
      idA === event.pointerId ? { x: event.clientX, y: event.clientY } : ptA;
    const nextB =
      idB === event.pointerId ? { x: event.clientX, y: event.clientY } : ptB;
    const newMidX = (nextA.x + nextB.x) / 2;
    const newMidY = (nextA.y + nextB.y) / 2;
    const newDist = Math.hypot(nextB.x - nextA.x, nextB.y - nextA.y);
    let nextCam = panMossCameraByScreenDelta(
      refs.currentCameraRef.current,
      newMidX - oldMidX,
      newMidY - oldMidY,
      vw,
      vh
    );
    if (oldDist > 4 && newDist > 4) {
      nextCam = zoomMossCameraAtPoint(
        nextCam,
        nextCam.zoom * (newDist / oldDist),
        newMidX,
        newMidY,
        vw,
        vh
      );
    }
    refs.currentCameraRef.current = nextCam;
    refs.targetCameraRef.current = nextCam;
    refs.dragStateRef.current.moved = true;
    setIsDragging(true);
    wakeLoop();
    return;
  }
  if (
    prev &&
    refs.dragStateRef.current.active &&
    refs.dragStateRef.current.pointerId === event.pointerId
  ) {
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    refs.dragStateRef.current.travel += Math.hypot(dx, dy);
    if (refs.dragStateRef.current.travel >= DRAG_THRESHOLD_PX) {
      refs.dragStateRef.current.moved = true;
      setIsDragging(true);
      const nextCam = panMossCameraByScreenDelta(
        refs.currentCameraRef.current,
        dx,
        dy,
        vw,
        vh
      );
      refs.currentCameraRef.current = nextCam;
      refs.targetCameraRef.current = nextCam;
      wakeLoop();
    }
    return;
  }
  const overScreen = hitTestScreenPoint(event.clientX, event.clientY);
  setIsHoveringScreen((current) =>
    current === overScreen ? current : overScreen
  );
  const brush = refs.pointerBrushRef.current;
  if (overScreen) {
    brush.active = false;
  } else {
    const worldPt = viewportToWorld(
      event.clientX,
      event.clientY,
      refs.currentCameraRef.current,
      vw,
      vh
    );
    const nowMs = performance.now();
    const dtMove = Math.max(0.008, (nowMs - brush.lastMoveAtMs) / 1000);
    if (brush.active && dtMove < 0.25) {
      const rawVx = (worldPt.x - brush.worldX) / dtMove;
      const rawVy = (worldPt.y - brush.worldY) / dtMove;
      const maxSpeed = 1400;
      const speed = Math.hypot(rawVx, rawVy);
      const scale = speed > maxSpeed ? maxSpeed / speed : 1;
      brush.velX = brush.velX * 0.45 + rawVx * scale * 0.55;
      brush.velY = brush.velY * 0.45 + rawVy * scale * 0.55;
    } else {
      brush.velX = 0;
      brush.velY = 0;
    }
    brush.worldX = worldPt.x;
    brush.worldY = worldPt.y;
    brush.lastMoveAtMs = nowMs;
    brush.active = true;
  }
};
