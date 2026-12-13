import { useCallback } from "react";
import type { MossProjectSlide } from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { MossSlideSource } from "./moss-renderer-types";
import { prefersReducedMotion } from "./moss-world-environment";
import type { MossWorldRefs } from "./moss-world-refs";
import { getMossSlide, getMossStill } from "./moss-world-still";

const getSelectedSlide = (refs: MossWorldRefs) =>
  getMossSlide(refs.activeIndexRef.current, refs.slideIndicesRef.current);

export const loadSelectedMossVideo = (
  refs: MossWorldRefs,
  lifetime: AbortSignal | null,
  onReady: () => void
) => {
  const slide = getSelectedSlide(refs);
  const cache = refs.videoCacheRef.current;
  if (
    !(refs.rendererRef.current && lifetime) ||
    lifetime.aborted ||
    slide?.kind !== "video" ||
    cache.has(slide.src)
  ) {
    return;
  }
  const video = document.createElement("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  const notifySelected = () => {
    if (getSelectedSlide(refs) === slide) {
      onReady();
    }
  };
  video.addEventListener("loadeddata", notifySelected, { signal: lifetime });
  video.addEventListener("canplay", notifySelected, { signal: lifetime });
  cache.set(slide.src, video);
  video.src = slide.src;
};

/** What the screen draws for a project's slide, from whatever has loaded. */
export const getMossSlideSource = (
  refs: MossWorldRefs,
  projectIndex: number,
  slide: MossProjectSlide
): MossSlideSource => {
  const still = getMossStill(slide);
  return {
    glowColor: mossProjects[projectIndex].glowColor,
    image: (still && refs.imageCacheRef.current.get(still)) || null,
    video:
      slide.kind === "video"
        ? (refs.videoCacheRef.current.get(slide.src) ?? null)
        : null,
  };
};

export const useMossMedia = (refs: MossWorldRefs) => {
  const pushActiveMedia = useCallback(() => {
    const renderer = refs.rendererRef.current;
    const slide = getSelectedSlide(refs);
    // A swipe in progress owns the screen until the finger lets go.
    if (!(renderer && slide) || refs.swipeRef.current.active) {
      return;
    }
    const source = getMossSlideSource(refs, refs.activeIndexRef.current, slide);
    const presented = refs.presentedSlideRef.current;
    const playable =
      source.video &&
      source.video.readyState >= 2 &&
      source.video.videoWidth > 0;
    if (!(source.image || playable)) {
      // Keep the last screen until the selected slide can actually be drawn.
      if (!presented) {
        renderer.setActiveMedia(source, null);
      }
      return;
    }
    if (
      presented?.slide === slide &&
      presented.source.image === source.image &&
      presented.source.video === source.video
    ) {
      return;
    }
    if (presented?.slide !== slide) {
      const direction = refs.pendingSlideDirectionRef.current;
      const animate = presented && direction !== 0 && !prefersReducedMotion();
      refs.previousSlideSourceRef.current = animate ? presented.source : null;
      refs.slideMixRef.current = animate ? 0 : 1;
      refs.slideFromRef.current = 0;
      refs.slideDirRef.current = animate ? direction : 0;
      refs.slideAnimStartRef.current = animate ? performance.now() : null;
    }
    refs.presentedSlideRef.current = { slide, source };
    renderer.setActiveMedia(source, refs.previousSlideSourceRef.current);
  }, [refs]);

  const syncVideoPlayback = useCallback((): boolean => {
    const activeSlide = getSelectedSlide(refs);
    let playing = false;
    for (const [src, video] of refs.videoCacheRef.current) {
      if (activeSlide?.kind === "video" && activeSlide.src === src) {
        if (video.paused) {
          video.play().catch(() => undefined);
        }
        playing = !(video.paused || video.ended) && video.readyState >= 2;
      } else if (!video.paused) {
        video.pause();
      }
    }
    return playing;
  }, [refs]);
  return { pushActiveMedia, syncVideoPlayback };
};
