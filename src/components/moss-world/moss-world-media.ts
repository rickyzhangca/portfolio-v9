import { useCallback } from "react";
import { clampSlideIndex, type MossProjectSlide } from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { MossSlideSource } from "./moss-renderer-types";
import type { MossWorldRefs } from "./moss-world-refs";

export const useMossMedia = (refs: MossWorldRefs) => {
  const buildSlideSource = useCallback(
    (projectIndex: number, slide: MossProjectSlide): MossSlideSource => {
      const project = mossProjects[projectIndex] ?? mossProjects[0];
      if (slide.kind === "video") {
        const video = refs.videoCacheRef.current.get(slide.src) ?? null;
        const posterImg = slide.poster
          ? (refs.imageCacheRef.current.get(slide.poster) ?? null)
          : null;
        return {
          glowColor: project.glowColor,
          image: posterImg,
          video,
        };
      }
      return {
        glowColor: project.glowColor,
        image: refs.imageCacheRef.current.get(slide.src) ?? null,
        video: null,
      };
    },
    [refs]
  );
  const pushActiveMedia = useCallback(
    (previous?: MossSlideSource | null) => {
      const renderer = refs.rendererRef.current;
      const projectIndex = refs.activeIndexRef.current;
      const project = mossProjects[projectIndex];
      if (!(renderer && project)) {
        return;
      }
      const slideIndex = clampSlideIndex(
        refs.slideIndicesRef.current[projectIndex] ?? 0,
        project.slides.length
      );
      const slide = project.slides[slideIndex];
      if (!slide) {
        return;
      }
      const current = buildSlideSource(projectIndex, slide);
      const prev =
        previous === undefined ? refs.previousSlideSourceRef.current : previous;
      renderer.setActiveMedia(current, prev);
    },
    [buildSlideSource, refs]
  );
  const syncVideoPlayback = useCallback((): boolean => {
    let anyPlaying = false;
    const currentIdx = refs.activeIndexRef.current;
    for (let index = 0; index < mossProjects.length; index += 1) {
      const project = mossProjects[index];
      const slideIdx = clampSlideIndex(
        refs.slideIndicesRef.current[index] ?? 0,
        project.slides.length
      );
      for (let s = 0; s < project.slides.length; s += 1) {
        const slide = project.slides[s];
        if (slide.kind !== "video") {
          continue;
        }
        const video = refs.videoCacheRef.current.get(slide.src);
        if (!video) {
          continue;
        }
        const shouldPlay = index === currentIdx && s === slideIdx;
        if (shouldPlay) {
          if (video.paused) {
            video.play().catch(() => undefined);
          }
          if (!(video.paused || video.ended) && video.readyState >= 2) {
            anyPlaying = true;
          }
        } else if (!video.paused) {
          video.pause();
        }
      }
    }
    return anyPlaying;
  }, [refs]);
  return { buildSlideSource, pushActiveMedia, syncVideoPlayback };
};
