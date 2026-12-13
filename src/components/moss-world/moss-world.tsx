import { useAtomValue } from "jotai";
import { useCallback, useState } from "react";
import { lightingModeAtom } from "@/context/atoms";
import { clampStationIndex, MOSS_STATION_COUNT } from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { MossRenderFrameState } from "./moss-renderer";
import { useMossControls, usePauseDeskLamp } from "./moss-world-controls";
import {
  getMossFrameState,
  measureGlassLenses as measureMossGlassLenses,
} from "./moss-world-frame";
import { useMossInput } from "./moss-world-input";
import { useMossKeyboard } from "./moss-world-keyboard";
import { useMossLoop } from "./moss-world-loop";
import { useMossMedia } from "./moss-world-media";
import { useMossMediaPreload } from "./moss-world-media-preload";
import type { MossWorldProps } from "./moss-world-props";
import { useMossWorldRefs } from "./moss-world-refs";
import { useMossRendererSetup } from "./moss-world-renderer-setup";
import { useMossSelection } from "./moss-world-selection";
import { MossWorldView } from "./moss-world-view";

export type { MossWorldProps } from "./moss-world-props";
export { warmMossWorld } from "./moss-world-warm";

export const MossWorld = ({
  canvasWindow,
  deskHidden = true,
  initialIndex,
  onAscentComplete,
  onDescentStart,
  onFirstFrame,
  onRequestClose,
}: MossWorldProps) => {
  const safeInitialIndex = clampStationIndex(initialIndex, MOSS_STATION_COUNT);

  const [activeIndex, setActiveIndex] = useState(safeInitialIndex);
  const [slideIndices, setSlideIndices] = useState<number[]>(() =>
    mossProjects.map(() => 0)
  );
  const [isFallback, setIsFallback] = useState(false);
  const [isHoveringScreen, setIsHoveringScreen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);
  const [hudShown, setHudShown] = useState(deskHidden);
  const night = useAtomValue(lightingModeAtom) === "nocturne";
  const refs = useMossWorldRefs(
    {
      canvasWindow,
      initialIndex,
      onAscentComplete,
      onDescentStart,
      onFirstFrame,
      onRequestClose,
    },
    deskHidden,
    safeInitialIndex,
    night
  );
  usePauseDeskLamp();

  const { pushActiveMedia, syncVideoPlayback } = useMossMedia(refs);

  const measureGlassLenses = useCallback(
    () => measureMossGlassLenses(refs),
    [refs]
  );

  const getFrameState = useCallback(
    (includeLenses = refs.deskHiddenRef.current): MossRenderFrameState =>
      getMossFrameState(refs, includeLenses),
    [refs]
  );

  const {
    captureForSweep,
    captureForSweepRef,
    resetDeskWindowStyle,
    scheduleFrame,
    wakeLoop,
  } = useMossLoop({
    deskHidden,
    getFrameState,
    measureGlassLenses,
    night,
    refs,
    setHudShown,
    syncVideoPlayback,
  });

  const activeSlideIndex = slideIndices[activeIndex] ?? 0;
  const { loadSelectedVideo, prefetchProject } = useMossMediaPreload({
    activeIndex,
    activeSlideIndex,
    captureForSweep,
    getFrameState,
    isFallback,
    isHudVisible: hudShown || isFallback,
    measureGlassLenses,
    pushActiveMedia,
    refs,
    safeInitialIndex,
    syncVideoPlayback,
    wakeLoop,
  });

  useMossRendererSetup({
    activeIndex,
    activeSlide: activeSlideIndex,
    captureForSweepRef,
    loadSelectedVideo,
    measureGlassLenses,
    pushActiveMedia,
    refs,
    setHudShown,
    setIsFallback,
    wakeLoop,
  });

  const { handleNextSlide, handleStepProject, selectProject } =
    useMossSelection({
      pushActiveMedia,
      refs,
      setActiveIndex,
      setSlideIndices,
      syncVideoPlayback,
      wakeLoop,
    });

  const {
    handleBackHoverChange,
    handleDockLayout,
    handleBackPressChange,
    hitTestScreenPoint,
    requestClose,
    resetCamera,
    zoomInPlace,
  } = useMossControls({
    getFrameState,
    measureGlassLenses,
    refs,
    resetDeskWindowStyle,
    scheduleFrame,
    wakeLoop,
  });

  useMossKeyboard({
    handleStepProject,
    refs,
    requestClose,
    resetCamera,
    selectProject,
    wakeLoop,
    zoomInPlace,
  });

  useMossInput({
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
  });

  return (
    <MossWorldView
      activeIndex={activeIndex}
      backButtonRef={refs.backButtonRef}
      canvasRef={refs.canvasRef}
      dockRef={refs.dockRef}
      fallbackScreenRef={refs.fallbackScreenRef}
      hudCardRef={refs.hudCardRef}
      hudShown={hudShown}
      isDragging={isDragging}
      isFallback={isFallback}
      isHoveringScreen={isHoveringScreen}
      onBackHoverChange={handleBackHoverChange}
      onBackPressChange={handleBackPressChange}
      onClose={requestClose}
      onDockLayout={handleDockLayout}
      onNextSlide={handleNextSlide}
      onPrefetchProject={prefetchProject}
      onSelectProject={selectProject}
      screenRef={refs.screenRef}
      slideIndices={slideIndices}
      stageRef={refs.stageRef}
      tapPulse={tapPulse}
    />
  );
};
