import { useEffect } from "react";
import { MOSS_STATION_COUNT } from "@/lib/moss-project";
import type { MossWorldRefs } from "./moss-world-refs";

interface KeyboardOptions {
  handleStepProject: (delta: number) => void;
  refs: MossWorldRefs;
  requestClose: () => void;
  resetCamera: () => void;
  selectProject: (index: number) => void;
  wakeLoop: () => void;
  zoomInPlace: (zoom: number) => void;
}

const KEYBOARD_ZOOM_FACTOR = 1.18;

export const useMossKeyboard = ({
  handleStepProject,
  refs,
  requestClose,
  resetCamera,
  selectProject,
  wakeLoop,
  zoomInPlace,
}: KeyboardOptions) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        handleStepProject(1);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        handleStepProject(-1);
        return;
      }
      if (event.key >= "1" && event.key <= String(MOSS_STATION_COUNT)) {
        event.preventDefault();
        selectProject(Number(event.key) - 1);
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomInPlace(refs.targetCameraRef.current.zoom * KEYBOARD_ZOOM_FACTOR);
        return;
      }
      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomInPlace(refs.targetCameraRef.current.zoom / KEYBOARD_ZOOM_FACTOR);
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        resetCamera();
        return;
      }
      if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        refs.renderModeRef.current =
          refs.renderModeRef.current === "ascii" ? "flow" : "ascii";
        wakeLoop();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleStepProject,
    refs,
    requestClose,
    resetCamera,
    selectProject,
    wakeLoop,
    zoomInPlace,
  ]);
};
