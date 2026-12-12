import { type Dispatch, type SetStateAction, useCallback } from "react";
import {
  clampSlideIndex,
  clampStationIndex,
  MOSS_STATION_COUNT,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import { prefersReducedMotion } from "./moss-world-environment";
import type { useMossMedia } from "./moss-world-media";
import type { MossWorldRefs } from "./moss-world-refs";

interface SelectionOptions extends ReturnType<typeof useMossMedia> {
  refs: MossWorldRefs;
  setActiveIndex: Dispatch<SetStateAction<number>>;
  setSlideIndices: Dispatch<SetStateAction<number[]>>;
  wakeLoop: () => void;
}

export const useMossSelection = ({
  buildSlideSource,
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
      const prevProject = mossProjects[prevIdx];
      const prevSlideIdx = prevProject
        ? clampSlideIndex(
            refs.slideIndicesRef.current[prevIdx] ?? 0,
            prevProject.slides.length
          )
        : 0;
      const prevSlide = prevProject?.slides[prevSlideIdx];
      const prevSource = prevSlide
        ? buildSlideSource(prevIdx, prevSlide)
        : null;
      refs.previousSlideSourceRef.current = prevSource;
      refs.activeIndexRef.current = clamped;
      setActiveIndex(clamped);
      if (prefersReducedMotion()) {
        refs.slideMixRef.current = 1;
        refs.slideDirRef.current = 0;
        refs.slideAnimStartRef.current = null;
      } else {
        refs.slideMixRef.current = 0;
        if (directionHint === undefined) {
          refs.slideDirRef.current = clamped > prevIdx ? 1 : -1;
        } else {
          refs.slideDirRef.current = Math.sign(directionHint);
        }
        refs.slideAnimStartRef.current = performance.now();
      }
      pushActiveMedia(prevSource);
      syncVideoPlayback();
      wakeLoop();
    },
    [
      buildSlideSource,
      pushActiveMedia,
      refs,
      setActiveIndex,
      syncVideoPlayback,
      wakeLoop,
    ]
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
      const prevSlide = project.slides[prevSlideIdx];
      const prevSource = prevSlide
        ? buildSlideSource(projectIndex, prevSlide)
        : null;
      refs.previousSlideSourceRef.current = prevSource;
      const updated = [...refs.slideIndicesRef.current];
      updated[projectIndex] = clampedSlide;
      refs.slideIndicesRef.current = updated;
      setSlideIndices(updated);
      if (prefersReducedMotion()) {
        refs.slideMixRef.current = 1;
        refs.slideDirRef.current = 0;
        refs.slideAnimStartRef.current = null;
      } else {
        refs.slideMixRef.current = 0;
        refs.slideDirRef.current = clampedSlide > prevSlideIdx ? 1 : -1;
        refs.slideAnimStartRef.current = performance.now();
      }
      pushActiveMedia(prevSource);
      syncVideoPlayback();
      wakeLoop();
    },
    [
      buildSlideSource,
      pushActiveMedia,
      refs,
      setSlideIndices,
      syncVideoPlayback,
      wakeLoop,
    ]
  );
  const handleNextSlide = useCallback(() => {
    const index = refs.activeIndexRef.current;
    const project = mossProjects[index];
    const currentSlide = refs.slideIndicesRef.current[index] ?? 0;
    selectSlide(index, wrapSlideIndex(currentSlide + 1, project.slides.length));
  }, [refs, selectSlide]);
  return { handleNextSlide, handleStepProject, selectProject };
};
