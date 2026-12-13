import { useCallback, useEffect, useRef } from "react";
import { mossProjects } from "@/scenes/data/moss-projects";
import type { MossRenderFrameState } from "./moss-renderer-types";
import { loadSelectedMossVideo } from "./moss-world-media";
import type { MossWorldRefs } from "./moss-world-refs";
import {
  decodeMossStill,
  getMossSlide,
  getMossStill,
  getNextMossStill,
  loadMossStill,
} from "./moss-world-still";

interface PreloadOptions {
  activeIndex: number;
  activeSlideIndex: number;
  captureForSweep: () => void;
  getFrameState: () => MossRenderFrameState;
  isFallback: boolean;
  isHudVisible: boolean;
  measureGlassLenses: () => void;
  pushActiveMedia: () => void;
  refs: MossWorldRefs;
  safeInitialIndex: number;
  syncVideoPlayback: () => boolean;
  wakeLoop: () => void;
}

const INITIAL_CAPTURE_WINDOW_MS = 600;

const scheduleStillPrefetch = (callback: () => void) => {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(callback);
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(callback, 200);
  return () => clearTimeout(id);
};

export const useMossMediaPreload = ({
  activeIndex,
  activeSlideIndex,
  captureForSweep,
  getFrameState,
  isFallback,
  isHudVisible,
  measureGlassLenses,
  pushActiveMedia,
  refs,
  safeInitialIndex,
  syncVideoPlayback,
  wakeLoop,
}: PreloadOptions) => {
  const lifetimeRef = useRef<AbortSignal | null>(null);
  const pendingStillsRef = useRef(new Set<string>());
  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime.signal;
    const pendingStills = pendingStillsRef.current;
    const imageCache = refs.imageCacheRef.current;
    const videoCache = refs.videoCacheRef.current;
    return () => {
      lifetime.abort();
      pendingStills.clear();
      for (const video of videoCache.values()) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      videoCache.clear();
      for (const image of imageCache.values()) {
        if ("close" in image) {
          image.close();
        }
      }
      imageCache.clear();
      refs.presentedSlideRef.current = null;
      refs.previousSlideSourceRef.current = null;
    };
  }, [refs]);

  const loadStill = useCallback(
    (src: string | undefined, priority: "auto" | "low") => {
      const lifetime = lifetimeRef.current;
      const pending = pendingStillsRef.current;
      const cache = refs.imageCacheRef.current;
      if (
        !(src && lifetime) ||
        lifetime.aborted ||
        pending.has(src) ||
        cache.has(src) ||
        typeof Image === "undefined"
      ) {
        return;
      }
      pending.add(src);
      loadMossStill(src, priority).then(async (image) => {
        if (lifetime.aborted) {
          return;
        }
        const decoded = image ? await decodeMossStill(image) : null;
        if (lifetime.aborted) {
          if (decoded && "close" in decoded) {
            decoded.close();
          }
          return;
        }
        pending.delete(src);
        if (!decoded) {
          return;
        }
        cache.set(src, decoded);
        const projectIndex = refs.activeIndexRef.current;
        const activeSlide = getMossSlide(
          projectIndex,
          refs.slideIndicesRef.current
        );
        if (getMossStill(activeSlide) !== src) {
          return;
        }
        pushActiveMedia();
        wakeLoop();
        const renderer = refs.rendererRef.current;
        if (
          renderer &&
          projectIndex === safeInitialIndex &&
          performance.now() - refs.mountedAtRef.current <
            INITIAL_CAPTURE_WINDOW_MS
        ) {
          measureGlassLenses();
          renderer.render(getFrameState());
          captureForSweep();
        }
      });
    },
    [
      captureForSweep,
      getFrameState,
      measureGlassLenses,
      pushActiveMedia,
      refs,
      safeInitialIndex,
      wakeLoop,
    ]
  );

  const loadSelectedVideo = useCallback(() => {
    loadSelectedMossVideo(refs, lifetimeRef.current, () => {
      pushActiveMedia();
      syncVideoPlayback();
      wakeLoop();
    });
  }, [pushActiveMedia, refs, syncVideoPlayback, wakeLoop]);

  useEffect(() => {
    if (!isFallback) {
      loadStill(
        getMossStill(mossProjects[activeIndex].slides[activeSlideIndex]),
        "auto"
      );
      loadSelectedVideo();
      pushActiveMedia();
    }
  }, [
    activeIndex,
    activeSlideIndex,
    isFallback,
    loadSelectedVideo,
    loadStill,
    pushActiveMedia,
  ]);

  useEffect(() => {
    if (!isHudVisible) {
      return;
    }
    const indices = refs.slideIndicesRef.current;
    const next = getNextMossStill(activeIndex, activeSlideIndex, indices);
    // A swipe can reveal either neighbour, so both wait in the cache.
    const previous = getMossStill(getMossSlide(activeIndex - 1, indices));
    return scheduleStillPrefetch(() => {
      loadStill(next, "low");
      loadStill(previous, "low");
    });
  }, [activeIndex, activeSlideIndex, isHudVisible, loadStill, refs]);

  const prefetchProject = useCallback(
    (index: number) => {
      if (index !== refs.activeIndexRef.current) {
        loadStill(
          getMossStill(getMossSlide(index, refs.slideIndicesRef.current)),
          "low"
        );
      }
    },
    [loadStill, refs]
  );
  return { loadSelectedVideo, prefetchProject };
};
