import { useEffect } from "react";
import { viewportToWorld } from "@/lib/moss-floor";
import { mossProjects } from "@/scenes/data/moss-projects";
import { getViewportSize } from "./moss-world-environment";
import {
  DRAG_THRESHOLD_PX,
  type MossInputOptions,
  normalizeWheelDeltaY,
} from "./moss-world-input-types";
import { handleMossPointerMove } from "./moss-world-pointer-move";
import { endMossSwipe } from "./moss-world-swipe";

const WHEEL_ZOOM_SENSITIVITY = 0.0014;
const PINCH_WHEEL_MULTIPLIER = 3.0;
const DOUBLE_CLICK_INSPECT_ZOOM = 1.3;

export const useMossInput = ({
  handleNextSlide,
  hitTestScreenPoint,
  refs,
  resetCamera,
  selectProject,
  setIsDragging,
  setIsHoveringScreen,
  setTapPulse,
  wakeLoop,
  zoomInPlace,
}: MossInputOptions) => {
  useEffect(() => {
    const stage = refs.stageRef.current;
    if (!stage) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { height: vh } = getViewportSize();
      const rawDelta = normalizeWheelDeltaY(event, vh);
      if (rawDelta === 0) {
        return;
      }
      const sensitivity = event.ctrlKey
        ? WHEEL_ZOOM_SENSITIVITY * PINCH_WHEEL_MULTIPLIER
        : WHEEL_ZOOM_SENSITIVITY;
      const factor = Math.exp(-rawDelta * sensitivity);
      zoomInPlace(refs.targetCameraRef.current.zoom * factor);
    };
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      refs.activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic test events may not have an active browser pointer.
      }
      if (refs.activePointersRef.current.size === 1) {
        refs.dragStateRef.current = {
          active: true,
          button: event.button,
          moved: false,
          pointerId: event.pointerId,
          travel: 0,
        };
      } else {
        // A second finger turns the swipe into a pinch.
        refs.dragStateRef.current.moved = true;
        endMossSwipe(refs, selectProject, wakeLoop);
      }
    };
    const pointerOptions = {
      handleNextSlide,
      hitTestScreenPoint,
      refs,
      resetCamera,
      selectProject,
      setIsDragging,
      setIsHoveringScreen,
      setTapPulse,
      wakeLoop,
      zoomInPlace,
    };
    const handlePointerMove = (event: globalThis.PointerEvent) =>
      handleMossPointerMove(pointerOptions, event);
    const finishPointer = (
      event: globalThis.PointerEvent,
      cancelled: boolean
    ) => {
      const drag = refs.dragStateRef.current;
      const wasPrimaryTap =
        !cancelled &&
        drag.active &&
        drag.pointerId === event.pointerId &&
        !drag.moved &&
        drag.travel < DRAG_THRESHOLD_PX &&
        (event.pointerType !== "mouse" || drag.button === 0);
      refs.activePointersRef.current.delete(event.pointerId);
      if (stage.hasPointerCapture?.(event.pointerId)) {
        try {
          stage.releasePointerCapture(event.pointerId);
        } catch {
          // Ignore release errors on detached pointers.
        }
      }
      if (refs.activePointersRef.current.size === 0) {
        drag.active = false;
        drag.pointerId = -1;
        setIsDragging(false);
        endMossSwipe(refs, selectProject, wakeLoop);
      }
      if (!wasPrimaryTap) {
        return;
      }
      if (hitTestScreenPoint(event.clientX, event.clientY)) {
        const project = mossProjects[refs.activeIndexRef.current];
        if (!project) {
          return;
        }
        if (project.slides.length > 1) {
          handleNextSlide();
        } else {
          setTapPulse((count) => count + 1);
          window.open(project.url, "_blank", "noopener,noreferrer");
        }
      } else {
        const { height: vh, width: vw } = getViewportSize();
        const worldPt = viewportToWorld(
          event.clientX,
          event.clientY,
          refs.currentCameraRef.current,
          vw,
          vh
        );
        refs.meadowRippleRef.current = {
          startedAtSec: refs.timeSecondsRef.current,
          strength: 1,
          x: worldPt.x,
          y: worldPt.y,
        };
        wakeLoop();
      }
    };
    const handlePointerUp = (event: globalThis.PointerEvent) =>
      finishPointer(event, false);
    const handlePointerCancel = (event: globalThis.PointerEvent) =>
      finishPointer(event, true);
    const handlePointerLeave = () => {
      if (refs.activePointersRef.current.size === 0) {
        refs.pointerBrushRef.current.active = false;
        setIsHoveringScreen(false);
        wakeLoop();
      }
    };
    const handleDoubleClick = (event: globalThis.MouseEvent) => {
      if (hitTestScreenPoint(event.clientX, event.clientY)) {
        if (refs.targetCameraRef.current.zoom > 1.18) {
          resetCamera();
        } else {
          zoomInPlace(DOUBLE_CLICK_INSPECT_ZOOM);
        }
        return;
      }
      resetCamera();
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    stage.addEventListener("pointerdown", handlePointerDown);
    stage.addEventListener("pointermove", handlePointerMove, { passive: true });
    stage.addEventListener("pointerup", handlePointerUp);
    stage.addEventListener("pointercancel", handlePointerCancel);
    stage.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });
    stage.addEventListener("dblclick", handleDoubleClick);
    return () => {
      stage.removeEventListener("wheel", handleWheel);
      stage.removeEventListener("pointerdown", handlePointerDown);
      stage.removeEventListener("pointermove", handlePointerMove);
      stage.removeEventListener("pointerup", handlePointerUp);
      stage.removeEventListener("pointercancel", handlePointerCancel);
      stage.removeEventListener("pointerleave", handlePointerLeave);
      stage.removeEventListener("dblclick", handleDoubleClick);
    };
  }, [
    handleNextSlide,
    hitTestScreenPoint,
    refs,
    resetCamera,
    selectProject,
    setIsDragging,
    setIsHoveringScreen,
    setTapPulse,
    wakeLoop,
    zoomInPlace,
  ]);
};
