import { type Dispatch, type SetStateAction, useCallback } from "react";
import {
  clampSlideIndex,
  clampStationIndex,
  MOSS_STATION_COUNT,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { useMossMedia } from "./moss-world-media";
import type { MossWorldRefs } from "./moss-world-refs";

interface SelectionOptions extends ReturnType<typeof useMossMedia> {
  refs: MossWorldRefs;
  setActiveIndex: Dispatch<SetStateAction<number>>;
  setSlideIndices: Dispatch<SetStateAction<number[]>>;
  wakeLoop: () => void;
}

export const useMossSelection = ({
  pushActiveMedia,
  refs,
  setActiveIndex,
  setSlideIndices,
  syncVideoPlayback,
  wakeLoop,
}: SelectionOptions) => {
  const selectProject = useCallback(
    (nextIndex: number, directionHint?: number) => {
      const clamped = clampStationIndex(nextIndex, MOSS_STATION_COUNT);
      const prevIdx = refs.activeIndexRef.current;
      if (clamped === prevIdx) {
        return;
      }
      refs.pendingSlideDirectionRef.current =
        directionHint === undefined
          ? Math.sign(clamped - prevIdx)
          : Math.sign(directionHint);
      refs.activeIndexRef.current = clamped;
      setActiveIndex(clamped);
      pushActiveMedia();
      syncVideoPlayback();
      wakeLoop();
    },
    [pushActiveMedia, refs, setActiveIndex, syncVideoPlayback, wakeLoop]
  );
  const handleStepProject = useCallback(
    (delta: number) => {
      const next = stepStationIndex(
        refs.activeIndexRef.current,
        delta,
        MOSS_STATION_COUNT
      );
      selectProject(next, delta);
    },
    [refs, selectProject]
  );
  const selectSlide = useCallback(
    (projectIndex: number, nextSlideIndex: number) => {
      const project = mossProjects[projectIndex];
      if (!project) {
        return;
      }
      const clampedSlide = clampSlideIndex(
        nextSlideIndex,
        project.slides.length
      );
      const prevSlideIdx = refs.slideIndicesRef.current[projectIndex] ?? 0;
      if (clampedSlide === prevSlideIdx) {
        return;
      }
      refs.pendingSlideDirectionRef.current = Math.sign(
        clampedSlide - prevSlideIdx
      );
      const updated = [...refs.slideIndicesRef.current];
      updated[projectIndex] = clampedSlide;
      refs.slideIndicesRef.current = updated;
      setSlideIndices(updated);
      pushActiveMedia();
      syncVideoPlayback();
      wakeLoop();
    },
    [pushActiveMedia, refs, setSlideIndices, syncVideoPlayback, wakeLoop]
  );
  const handleNextSlide = useCallback(() => {
    const index = refs.activeIndexRef.current;
    const project = mossProjects[index];
    const currentSlide = refs.slideIndicesRef.current[index] ?? 0;
    selectSlide(index, wrapSlideIndex(currentSlide + 1, project.slides.length));
  }, [refs, selectSlide]);
  return { handleNextSlide, handleStepProject, selectProject };
};
