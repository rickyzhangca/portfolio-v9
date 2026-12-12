import { useEffect } from "react";
import { mossProjects } from "@/scenes/data/moss-projects";
import type {
  MossRenderFrameState,
  MossSlideSource,
} from "./moss-renderer-types";
import type { MossWorldRefs } from "./moss-world-refs";

interface PreloadOptions {
  captureForSweep: () => void;
  getFrameState: () => MossRenderFrameState;
  measureGlassLenses: () => void;
  pushActiveMedia: (previous?: MossSlideSource | null) => void;
  refs: MossWorldRefs;
  safeInitialIndex: number;
  syncVideoPlayback: () => boolean;
  wakeLoop: () => void;
}

const INITIAL_CAPTURE_WINDOW_MS = 600;

export const useMossMediaPreload = ({
  captureForSweep,
  getFrameState,
  measureGlassLenses,
  pushActiveMedia,
  refs,
  safeInitialIndex,
  syncVideoPlayback,
  wakeLoop,
}: PreloadOptions) => {
  useEffect(() => {
    let cancelled = false;
    const imageCache = refs.imageCacheRef.current;
    const videoCache = refs.videoCacheRef.current;
    const loadImage = (src: string, projectIndex: number) => {
      if (imageCache.has(src) || typeof Image === "undefined") {
        return;
      }
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (cancelled) {
          return;
        }
        const commit = (decoded: HTMLImageElement | ImageBitmap) => {
          if (cancelled) {
            if (
              typeof ImageBitmap !== "undefined" &&
              decoded instanceof ImageBitmap
            ) {
              decoded.close();
            }
            return;
          }
          imageCache.set(src, decoded);
          if (projectIndex === refs.activeIndexRef.current) {
            pushActiveMedia();
            wakeLoop();
            if (
              projectIndex === safeInitialIndex &&
              performance.now() - refs.mountedAtRef.current <
                INITIAL_CAPTURE_WINDOW_MS &&
              refs.rendererRef.current
            ) {
              measureGlassLenses();
              refs.rendererRef.current.render(getFrameState());
              captureForSweep();
            }
          }
        };
        if (typeof createImageBitmap === "function") {
          createImageBitmap(img)
            .then((bitmap) => {
              refs.ownedBitmapsRef.current.push(bitmap);
              commit(bitmap);
            })
            .catch(() => commit(img));
        } else {
          commit(img);
        }
      };
      img.src = src;
    };
    const loadVideo = (src: string, projectIndex: number) => {
      if (videoCache.has(src)) {
        return;
      }
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      const onReady = () => {
        if (cancelled) {
          return;
        }
        if (projectIndex === refs.activeIndexRef.current) {
          pushActiveMedia();
          syncVideoPlayback();
          wakeLoop();
        }
      };
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("canplay", onReady);
      video.src = src;
      videoCache.set(src, video);
    };
    const orderedIndices = [
      safeInitialIndex,
      ...mossProjects
        .map((_, idx) => idx)
        .filter((idx) => idx !== safeInitialIndex),
    ];
    for (const projectIndex of orderedIndices) {
      const project = mossProjects[projectIndex];
      if (!project) {
        continue;
      }
      for (const slide of project.slides) {
        if (slide.kind === "image") {
          loadImage(slide.src, projectIndex);
        } else {
          if (slide.poster) {
            loadImage(slide.poster, projectIndex);
          }
          loadVideo(slide.src, projectIndex);
        }
      }
    }
    return () => {
      cancelled = true;
      for (const video of videoCache.values()) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      videoCache.clear();
      for (const bitmap of refs.ownedBitmapsRef.current) {
        bitmap.close();
      }
      refs.ownedBitmapsRef.current = [];
      imageCache.clear();
    };
  }, [
    captureForSweep,
    getFrameState,
    measureGlassLenses,
    pushActiveMedia,
    refs,
    safeInitialIndex,
    syncVideoPlayback,
    wakeLoop,
  ]);
};
