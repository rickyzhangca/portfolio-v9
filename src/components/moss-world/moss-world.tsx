import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { pauseLamp } from "@/components/lighting/desk-lamp";
import {
  clampSlideIndex,
  clampStationIndex,
  formatGlowRgbCss,
  MOSS_STATION_COUNT,
  type MossProjectSlide,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { getMossStationScrollStep } from "@/lib/moss-floor";
import { tw } from "@/lib/utils";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossHud } from "./moss-hud";
import {
  createMossRenderer,
  type MossRenderer,
  type MossRenderFrameState,
  type MossSlideSource,
} from "./moss-renderer";
import { captureDeskSnapshot } from "./moss-sweep";

export interface MossWorldProps {
  /** True once the enter wave has cleared and the desk underneath is hidden. */
  deskHidden?: boolean;
  initialIndex: number;
  onFirstFrame?: (bitmap: ImageBitmap) => void;
  onRequestClose: (
    beforeScreen: TexImageSource | null,
    origin: { x: number; y: number }
  ) => void;
}

/** Window after mount during which a landing floor tile refreshes the sweep texture. */
const ASSET_CAPTURE_WINDOW_MS = 2500;
/** Critically-damped spring parameters for silky camera travel. */
const SPRING_STIFFNESS = 280;
const SPRING_DAMPING = 34;
const SPRING_MASS = 0.9;
/** Settle tolerance for camera progress, velocity, and pointer parallax. */
const SETTLE_EPSILON = 0.0005;
/** Pointer parallax exponential smoothing rate (1/s). */
const POINTER_LERP_RATE = 10;
/** Slide crossfade duration in milliseconds. */
const SLIDE_MIX_DURATION_MS = 280;
/** Proximity (in station units) within which a video slide plays. */
const VIDEO_PLAY_DISTANCE = 1.5;
/** Line height fallback when converting DOM_DELTA_LINE wheel events. */
const WHEEL_LINE_PX = 16;
/** Maximum WebGPU canvas DPR for sharp yet fluid full-viewport rendering. */
const MAX_STAGE_DPR = 2;
/** Window after mount during which a late-decoding initial slide refreshes the sweep texture. */
const INITIAL_CAPTURE_WINDOW_MS = 600;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const getSidewaysDelta = (event: WheelEvent): number => {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaX * WHEEL_LINE_PX;
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaX * window.innerHeight;
  }
  return event.deltaX;
};

let warmedImages = false;

/**
 * Lightly prewarms project slide images on hover so the first station's screen
 * decodes immediately when Moss World opens.
 */
export const warmMossWorld = (): void => {
  if (warmedImages || typeof Image === "undefined") {
    return;
  }
  warmedImages = true;
  for (const project of mossProjects) {
    const [firstSlide] = project.slides;
    if (!firstSlide) {
      continue;
    }
    const src =
      firstSlide.kind === "image" ? firstSlide.src : firstSlide.poster;
    if (src) {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
    }
  }
};

export const MossWorld = ({
  deskHidden = true,
  initialIndex,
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
  const [tapPulse, setTapPulse] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(() =>
    typeof window === "undefined" ? 900 : window.innerHeight
  );
  // Scroll distance between stations, so the moss moves 1:1 with a scroll.
  const [scrollStep, setScrollStep] = useState(() =>
    typeof window === "undefined"
      ? 1000
      : getMossStationScrollStep(window.innerWidth, window.innerHeight)
  );
  const scrollStepRef = useRef(scrollStep);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const fallbackScreenRef = useRef<HTMLDivElement>(null);

  const rendererRef = useRef<MossRenderer | null>(null);
  const activeIndexRef = useRef(safeInitialIndex);
  const slideIndicesRef = useRef<number[]>(mossProjects.map(() => 0));
  const previousSlideSourceRef = useRef<Map<number, MossSlideSource>>(
    new Map()
  );

  // Camera & animation state stored in refs so rAF runs at 60/120fps with zero React churn.
  const currentProgressRef = useRef(safeInitialIndex);
  const velocityRef = useRef(0);
  const targetProgressRef = useRef(safeInitialIndex);
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const slideMixRef = useRef(1);
  const slideAnimStartRef = useRef<number | null>(null);
  const timeSecondsRef = useRef(0);
  const lastFrameMsRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const writtenScrollTopRef = useRef<number | null>(null);
  const mountedAtRef = useRef(performance.now());
  const firstFrameSentRef = useRef<boolean>(false);
  const closingRef = useRef<boolean>(false);

  // Media caches for the 9 stations.
  const imageCacheRef = useRef<Map<string, HTMLImageElement | ImageBitmap>>(
    new Map()
  );
  const ownedBitmapsRef = useRef<ImageBitmap[]>([]);
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const onFirstFrameRef = useRef(onFirstFrame);
  onFirstFrameRef.current = onFirstFrame;
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;

  // Pause the hidden desk's WebGPU lamp loop only while the desk is fully covered;
  // keep it live during the ~0.8s enter/exit wave overlap so unclipped desk pixels stay lit.
  useEffect(() => {
    if (!deskHidden) {
      pauseLamp(false, "moss-world");
      return;
    }
    pauseLamp(true, "moss-world");
    return () => pauseLamp(false, "moss-world");
  }, [deskHidden]);

  // Build a MossSlideSource for a given station & slide from loaded media caches.
  const buildSlideSource = useCallback(
    (stationIndex: number, slide: MossProjectSlide): MossSlideSource => {
      const project = mossProjects[stationIndex] ?? mossProjects[0];
      if (slide.kind === "video") {
        const video = videoCacheRef.current.get(slide.src) ?? null;
        const posterImg = slide.poster
          ? (imageCacheRef.current.get(slide.poster) ?? null)
          : null;
        return {
          glowColor: project.glowColor,
          image: posterImg,
          video,
        };
      }
      return {
        glowColor: project.glowColor,
        image: imageCacheRef.current.get(slide.src) ?? null,
        video: null,
      };
    },
    []
  );

  const pushStationMedia = useCallback(
    (stationIndex: number, previous?: MossSlideSource | null) => {
      const renderer = rendererRef.current;
      const project = mossProjects[stationIndex];
      if (!(renderer && project)) {
        return;
      }
      const slideIndex = clampSlideIndex(
        slideIndicesRef.current[stationIndex] ?? 0,
        project.slides.length
      );
      const slide = project.slides[slideIndex];
      if (!slide) {
        return;
      }
      const current = buildSlideSource(stationIndex, slide);
      const prev =
        previous === undefined
          ? (previousSlideSourceRef.current.get(stationIndex) ?? null)
          : previous;
      renderer.setStationMedia(stationIndex, current, prev);
    },
    [buildSlideSource]
  );

  const getFrameState = useCallback(
    (): MossRenderFrameState => ({
      pointerX: pointerCurrentRef.current.x,
      pointerY: pointerCurrentRef.current.y,
      slideMix: slideMixRef.current,
      stationProgress: currentProgressRef.current,
      timeSeconds: timeSecondsRef.current,
    }),
    []
  );

  // Synchronize video playback: play only when the video slide is active and near the camera.
  const syncVideoPlayback = useCallback((progress: number): boolean => {
    let anyPlaying = false;
    for (let index = 0; index < mossProjects.length; index += 1) {
      const project = mossProjects[index];
      const slideIdx = clampSlideIndex(
        slideIndicesRef.current[index] ?? 0,
        project.slides.length
      );
      for (let s = 0; s < project.slides.length; s += 1) {
        const slide = project.slides[s];
        if (slide.kind !== "video") {
          continue;
        }
        const video = videoCacheRef.current.get(slide.src);
        if (!video) {
          continue;
        }
        const shouldPlay =
          s === slideIdx && Math.abs(progress - index) < VIDEO_PLAY_DISTANCE;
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
  }, []);

  // Forward a fresh captured bitmap to the entering Sweep wave (if still in flight).
  const captureForSweep = useCallback(() => {
    const renderer = rendererRef.current;
    const notify = onFirstFrameRef.current;
    if (!(renderer && notify)) {
      return;
    }
    renderer
      .captureFrameBitmap(getFrameState())
      .then((bitmap) => {
        if (bitmap) {
          onFirstFrameRef.current?.(bitmap);
        }
      })
      .catch(() => undefined);
  }, [getFrameState]);

  const captureForSweepRef = useRef(captureForSweep);
  captureForSweepRef.current = captureForSweep;

  const tickRef = useRef<(now: number) => void>(() => undefined);

  const wakeLoop = useCallback(() => {
    if (rafIdRef.current !== null || closingRef.current) {
      return;
    }
    rafIdRef.current = requestAnimationFrame((now) => tickRef.current(now));
  }, []);

  tickRef.current = (now: number) => {
    rafIdRef.current = null;
    if (closingRef.current) {
      return;
    }

    const dt =
      lastFrameMsRef.current === null
        ? 1 / 60
        : clamp((now - lastFrameMsRef.current) / 1000, 0.001, 0.05);
    lastFrameMsRef.current = now;
    timeSecondsRef.current += dt;

    const reduced = prefersReducedMotion();

    // Advance camera spring toward scroll target.
    if (reduced) {
      currentProgressRef.current = targetProgressRef.current;
      velocityRef.current = 0;
      pointerCurrentRef.current.x = 0;
      pointerCurrentRef.current.y = 0;
      slideMixRef.current = 1;
      slideAnimStartRef.current = null;
    } else {
      const displacement =
        targetProgressRef.current - currentProgressRef.current;
      if (
        Math.abs(displacement) < SETTLE_EPSILON &&
        Math.abs(velocityRef.current) < SETTLE_EPSILON
      ) {
        currentProgressRef.current = targetProgressRef.current;
        velocityRef.current = 0;
      } else {
        const accel =
          (SPRING_STIFFNESS * displacement -
            SPRING_DAMPING * velocityRef.current) /
          SPRING_MASS;
        velocityRef.current += accel * dt;
        currentProgressRef.current += velocityRef.current * dt;
      }

      // Smooth pointer parallax.
      const pLerp = 1 - Math.exp(-POINTER_LERP_RATE * dt);
      const dx = pointerTargetRef.current.x - pointerCurrentRef.current.x;
      const dy = pointerTargetRef.current.y - pointerCurrentRef.current.y;
      if (Math.abs(dx) < SETTLE_EPSILON && Math.abs(dy) < SETTLE_EPSILON) {
        pointerCurrentRef.current.x = pointerTargetRef.current.x;
        pointerCurrentRef.current.y = pointerTargetRef.current.y;
      } else {
        pointerCurrentRef.current.x += dx * pLerp;
        pointerCurrentRef.current.y += dy * pLerp;
      }

      // Advance slide crossfade if active.
      if (slideAnimStartRef.current !== null) {
        const raw = clamp(
          (now - slideAnimStartRef.current) / SLIDE_MIX_DURATION_MS,
          0,
          1
        );
        slideMixRef.current = raw * raw * (3 - 2 * raw);
        if (raw >= 1) {
          slideAnimStartRef.current = null;
        }
      }
    }

    // Update active HUD station when crossing the midpoint between boulders.
    const nearest = clampStationIndex(
      Math.round(currentProgressRef.current),
      MOSS_STATION_COUNT
    );
    if (nearest !== activeIndexRef.current) {
      activeIndexRef.current = nearest;
      setActiveIndex(nearest);
    }

    const videoPlaying = syncVideoPlayback(currentProgressRef.current);

    const renderer = rendererRef.current;
    if (renderer) {
      renderer.render(getFrameState());
      if (!firstFrameSentRef.current) {
        firstFrameSentRef.current = true;
        captureForSweep();
      }
    }

    const isSettled =
      Math.abs(targetProgressRef.current - currentProgressRef.current) <
        SETTLE_EPSILON &&
      Math.abs(velocityRef.current) < SETTLE_EPSILON &&
      Math.abs(pointerTargetRef.current.x - pointerCurrentRef.current.x) <
        SETTLE_EPSILON &&
      Math.abs(pointerTargetRef.current.y - pointerCurrentRef.current.y) <
        SETTLE_EPSILON &&
      slideAnimStartRef.current === null &&
      !videoPlaying &&
      // The canopy sways and spores drift for as long as the floor is shown.
      !(renderer?.animated ?? false);

    if (isSettled) {
      lastFrameMsRef.current = null;
      return;
    }

    rafIdRef.current = requestAnimationFrame((nextNow) =>
      tickRef.current(nextNow)
    );
  };

  // Synchronously position the transparent native scroller at initialIndex with zero jump.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    const top = safeInitialIndex * scrollStepRef.current;
    writtenScrollTopRef.current = top;
    scroller.scrollTop = top;
    currentProgressRef.current = safeInitialIndex;
    targetProgressRef.current = safeInitialIndex;
    velocityRef.current = 0;
  }, [safeInitialIndex]);

  // Initialize WebGPU MossRenderer (or switch to graceful DOM fallback if unavailable).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setIsFallback(true);
      return;
    }

    const abortController = new AbortController();
    let destroyed = false;

    const handleResize = () => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      setViewportHeight(vh);
      const step = getMossStationScrollStep(vw, vh);
      if (step !== scrollStepRef.current) {
        scrollStepRef.current = step;
        setScrollStep(step);
        const scroller = scrollerRef.current;
        if (scroller) {
          const top = targetProgressRef.current * step;
          writtenScrollTopRef.current = top;
          scroller.scrollTop = top;
        }
      }
      const dpr = Math.min(MAX_STAGE_DPR, window.devicePixelRatio || 1);
      rendererRef.current?.resize(vw, vh, dpr);
      wakeLoop();
    };

    createMossRenderer(canvas, abortController.signal, {
      initialStation: Math.round(targetProgressRef.current),
      onAssetReady: () => {
        wakeLoop();
        if (
          performance.now() - mountedAtRef.current <
          ASSET_CAPTURE_WINDOW_MS
        ) {
          captureForSweepRef.current();
        }
      },
      reducedMotion: prefersReducedMotion(),
    })
      .then((renderer) => {
        if (destroyed || abortController.signal.aborted) {
          renderer?.destroy();
          return;
        }
        if (!renderer) {
          setIsFallback(true);
          return;
        }
        rendererRef.current = renderer;
        const dpr = Math.min(MAX_STAGE_DPR, window.devicePixelRatio || 1);
        renderer.resize(
          Math.max(1, window.innerWidth),
          Math.max(1, window.innerHeight),
          dpr
        );
        for (let i = 0; i < mossProjects.length; i += 1) {
          pushStationMedia(i, null);
        }
        wakeLoop();
      })
      .catch(() => {
        if (!destroyed) {
          setIsFallback(true);
        }
      });

    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      destroyed = true;
      abortController.abort();
      window.removeEventListener("resize", handleResize);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, [pushStationMedia, wakeLoop]);

  // Preload all 9 station images & videos and feed them into MossRenderer as they decode.
  useEffect(() => {
    let cancelled = false;
    const imageCache = imageCacheRef.current;
    const videoCache = videoCacheRef.current;

    const loadImage = (src: string, stationIndex: number) => {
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
          pushStationMedia(stationIndex);
          wakeLoop();
          if (
            stationIndex === safeInitialIndex &&
            performance.now() - mountedAtRef.current <
              INITIAL_CAPTURE_WINDOW_MS &&
            rendererRef.current
          ) {
            rendererRef.current.render(getFrameState());
            captureForSweep();
          }
        };

        if (typeof createImageBitmap === "function") {
          createImageBitmap(img)
            .then((bitmap) => {
              ownedBitmapsRef.current.push(bitmap);
              commit(bitmap);
            })
            .catch(() => commit(img));
        } else {
          commit(img);
        }
      };
      img.src = src;
    };

    const loadVideo = (src: string, stationIndex: number) => {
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
        pushStationMedia(stationIndex);
        syncVideoPlayback(currentProgressRef.current);
        wakeLoop();
      };
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("canplay", onReady);
      video.src = src;
      videoCache.set(src, video);
    };

    // Prioritize the initial station first, then load the remaining stations.
    const orderedIndices = [
      safeInitialIndex,
      ...mossProjects
        .map((_, idx) => idx)
        .filter((idx) => idx !== safeInitialIndex),
    ];

    for (const stationIndex of orderedIndices) {
      const project = mossProjects[stationIndex];
      if (!project) {
        continue;
      }
      for (const slide of project.slides) {
        if (slide.kind === "image") {
          loadImage(slide.src, stationIndex);
        } else {
          if (slide.poster) {
            loadImage(slide.poster, stationIndex);
          }
          loadVideo(slide.src, stationIndex);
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
      for (const bitmap of ownedBitmapsRef.current) {
        bitmap.close();
      }
      ownedBitmapsRef.current = [];
      imageCache.clear();
    };
  }, [
    captureForSweep,
    getFrameState,
    pushStationMedia,
    safeInitialIndex,
    syncVideoPlayback,
    wakeLoop,
  ]);

  // Smoothly glide scrollTop & camera to a target station index.
  const goToStation = useCallback(
    (nextIndex: number) => {
      const clamped = clampStationIndex(nextIndex, MOSS_STATION_COUNT);
      targetProgressRef.current = clamped;
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);

      const scroller = scrollerRef.current;
      if (scroller) {
        const top = clamped * scrollStepRef.current;
        writtenScrollTopRef.current = top;
        scroller.scrollTop = top;
      }

      if (prefersReducedMotion()) {
        currentProgressRef.current = clamped;
        velocityRef.current = 0;
      }
      syncVideoPlayback(clamped);
      wakeLoop();
    },
    [syncVideoPlayback, wakeLoop]
  );

  const handleStepStation = useCallback(
    (delta: number) => {
      const base = clampStationIndex(
        Math.round(targetProgressRef.current),
        MOSS_STATION_COUNT
      );
      const next = stepStationIndex(base, delta, MOSS_STATION_COUNT);
      goToStation(next);
    },
    [goToStation]
  );

  // Switch slide on a station with smooth crossfade mix in WebGPU.
  const selectSlide = useCallback(
    (stationIndex: number, nextSlideIndex: number) => {
      const project = mossProjects[stationIndex];
      if (!project) {
        return;
      }
      const clampedSlide = clampSlideIndex(
        nextSlideIndex,
        project.slides.length
      );
      const prevSlideIdx = slideIndicesRef.current[stationIndex] ?? 0;
      if (clampedSlide === prevSlideIdx) {
        return;
      }

      const prevSlide = project.slides[prevSlideIdx];
      const prevSource = prevSlide
        ? buildSlideSource(stationIndex, prevSlide)
        : null;
      if (prevSource) {
        previousSlideSourceRef.current.set(stationIndex, prevSource);
      }

      const updated = [...slideIndicesRef.current];
      updated[stationIndex] = clampedSlide;
      slideIndicesRef.current = updated;
      setSlideIndices(updated);

      if (prefersReducedMotion()) {
        slideMixRef.current = 1;
        slideAnimStartRef.current = null;
      } else {
        slideMixRef.current = 0;
        slideAnimStartRef.current = performance.now();
      }

      pushStationMedia(stationIndex, prevSource);
      syncVideoPlayback(currentProgressRef.current);
      wakeLoop();
    },
    [buildSlideSource, pushStationMedia, syncVideoPlayback, wakeLoop]
  );

  const handleHudSelectSlide = useCallback(
    (slideIndex: number) => {
      selectSlide(activeIndexRef.current, slideIndex);
    },
    [selectSlide]
  );

  // Native scroll & horizontal wheel forwarding on the transparent scroller.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }

    const handleScroll = () => {
      const top = scroller.scrollTop;
      if (
        writtenScrollTopRef.current !== null &&
        Math.abs(top - writtenScrollTopRef.current) < 1
      ) {
        return;
      }
      writtenScrollTopRef.current = null;
      const progress = clamp(
        top / scrollStepRef.current,
        0,
        MOSS_STATION_COUNT - 1
      );
      targetProgressRef.current = progress;
      if (prefersReducedMotion()) {
        currentProgressRef.current = progress;
        const nearest = clampStationIndex(
          Math.round(progress),
          MOSS_STATION_COUNT
        );
        if (nearest !== activeIndexRef.current) {
          activeIndexRef.current = nearest;
          setActiveIndex(nearest);
        }
      }
      wakeLoop();
    };

    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
        return;
      }
      event.preventDefault();
      scroller.scrollBy({
        behavior:
          event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? "instant" : "smooth",
        top: getSidewaysDelta(event),
      });
    };

    scroller.addEventListener("scroll", handleScroll, { passive: true });
    scroller.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      scroller.removeEventListener("wheel", handleWheel);
    };
  }, [wakeLoop]);

  // Close handler: capture current Moss World frame before handing off to exit Sweep.
  const requestClose = useCallback(
    (origin?: { x: number; y: number }) => {
      if (closingRef.current) {
        return;
      }
      closingRef.current = true;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      const resolveOrigin = (): { x: number; y: number } => {
        if (origin) {
          return origin;
        }
        const button = backButtonRef.current;
        if (button) {
          const rect = button.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            };
          }
        }
        return { x: 46, y: 46 };
      };

      const closeOrigin = resolveOrigin();
      const renderer = rendererRef.current;
      if (renderer) {
        renderer
          .captureFrameBitmap(getFrameState())
          .then((bitmap) => {
            onRequestCloseRef.current(
              bitmap ?? captureDeskSnapshot(),
              closeOrigin
            );
          })
          .catch(() => {
            onRequestCloseRef.current(captureDeskSnapshot(), closeOrigin);
          });
        return;
      }

      onRequestCloseRef.current(captureDeskSnapshot(), closeOrigin);
    },
    [getFrameState]
  );

  // Global keyboard shortcuts: Escape closes, arrows step, 1-9 jump directly.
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
        handleStepStation(1);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        handleStepStation(-1);
        return;
      }
      if (event.key >= "1" && event.key <= String(MOSS_STATION_COUNT)) {
        event.preventDefault();
        goToStation(Number(event.key) - 1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToStation, handleStepStation, requestClose]);

  const hitTestPoint = useCallback(
    (clientX: number, clientY: number): number | null => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const renderer = rendererRef.current;
      if (renderer) {
        const hit = renderer.hitTestScreen(
          clientX / vw,
          clientY / vh,
          getFrameState()
        );
        return hit ? hit.stationIndex : null;
      }
      const fallbackScreen = fallbackScreenRef.current;
      if (!fallbackScreen) {
        return null;
      }
      const rect = fallbackScreen.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return activeIndexRef.current;
      }
      return null;
    },
    [getFrameState]
  );

  const handlePointerMove = useCallback(
    (event: globalThis.PointerEvent) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      pointerTargetRef.current = {
        x: clamp((event.clientX / vw) * 2 - 1, -1, 1),
        y: clamp((event.clientY / vh) * 2 - 1, -1, 1),
      };
      wakeLoop();

      const hit = hitTestPoint(event.clientX, event.clientY);
      setIsHoveringScreen((prev) => {
        const next = hit !== null;
        return prev === next ? prev : next;
      });
    },
    [hitTestPoint, wakeLoop]
  );

  const handlePointerLeave = useCallback(() => {
    pointerTargetRef.current = { x: 0, y: 0 };
    setIsHoveringScreen(false);
    wakeLoop();
  }, [wakeLoop]);

  const handleStageClick = useCallback(
    (event: globalThis.MouseEvent) => {
      const hitStation = hitTestPoint(event.clientX, event.clientY);
      if (hitStation === null) {
        return;
      }
      if (hitStation !== activeIndexRef.current) {
        goToStation(hitStation);
        return;
      }
      const project = mossProjects[hitStation];
      if (!project) {
        return;
      }
      if (project.slides.length > 1) {
        const currentSlide = slideIndicesRef.current[hitStation] ?? 0;
        selectSlide(
          hitStation,
          wrapSlideIndex(currentSlide + 1, project.slides.length)
        );
      } else {
        setTapPulse((count) => count + 1);
        window.open(project.primaryLink.url, "_blank", "noopener,noreferrer");
      }
    },
    [goToStation, hitTestPoint, selectSlide]
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    scroller.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    scroller.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });
    scroller.addEventListener("click", handleStageClick);
    return () => {
      scroller.removeEventListener("pointermove", handlePointerMove);
      scroller.removeEventListener("pointerleave", handlePointerLeave);
      scroller.removeEventListener("click", handleStageClick);
    };
  }, [handlePointerLeave, handlePointerMove, handleStageClick]);

  const activeProject = mossProjects[activeIndex] ?? mossProjects[0];
  const activeSlideIndex = clampSlideIndex(
    slideIndices[activeIndex] ?? 0,
    activeProject.slides.length
  );
  const activeSlide =
    activeProject.slides[activeSlideIndex] ?? activeProject.slides[0];

  return (
    <div
      aria-label="Moss World"
      aria-modal="true"
      className="absolute inset-0 overflow-hidden bg-[#07110b]"
      data-moss-world=""
      role="dialog"
    >
      {/* WebGPU 3D Moss World surface */}
      {isFallback ? null : (
        <canvas
          className="pointer-events-none absolute inset-0 h-full w-full"
          data-glass-skip=""
          data-moss-canvas=""
          ref={canvasRef}
        />
      )}

      {/* Graceful fallback stage when WebGPU is unavailable (Firefox / happy-dom) */}
      {isFallback ? (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 pb-32 md:pb-16"
          data-moss-fallback=""
          style={{
            background: `radial-gradient(ellipse 68% 58% at 50% 42%, ${formatGlowRgbCss(activeProject.glowColor, 0.24)} 0%, rgb(15 36 22 / 0.85) 45%, rgb(6 15 10) 100%)`,
          }}
        >
          <div
            className="relative w-full max-w-[680px] overflow-hidden rounded-[28px] border border-white/15 bg-neutral-950 p-3 shadow-[0_32px_90px_-16px_rgba(0,0,0,0.8)] transition-transform duration-300"
            data-moss-fallback-screen=""
            data-tap-pulse={tapPulse}
            ref={fallbackScreenRef}
            style={{
              boxShadow: `0 32px 90px -16px rgba(0,0,0,0.82), 0 0 80px -10px ${formatGlowRgbCss(activeProject.glowColor, 0.32)}`,
            }}
          >
            <div className="aspect-[4/3] w-full overflow-hidden rounded-[18px] bg-black">
              {activeSlide.kind === "video" ? (
                <video
                  autoPlay
                  className="h-full w-full object-cover"
                  key={activeSlide.src}
                  loop
                  muted
                  playsInline
                  poster={activeSlide.poster}
                  src={activeSlide.src}
                />
              ) : (
                <img
                  alt={`${activeProject.title} — ${activeSlide.label}`}
                  className="h-full w-full object-cover"
                  height={900}
                  key={activeSlide.src}
                  src={activeSlide.src}
                  width={1200}
                />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Native transparent scroll surface driving camera travel */}
      <div
        className={tw(
          "hide-scrollbar absolute inset-0 z-10 overflow-y-auto overscroll-contain",
          isHoveringScreen && "cursor-pointer"
        )}
        data-moss-scroller=""
        ref={scrollerRef}
      >
        <div
          aria-hidden="true"
          style={{
            height: viewportHeight + (MOSS_STATION_COUNT - 1) * scrollStep,
            width: "100%",
          }}
        />
      </div>

      {/* Liquid Glass HUD card & Back button */}
      <MossHud
        activeIndex={activeIndex}
        activeSlideIndex={activeSlideIndex}
        backButtonRef={backButtonRef}
        onClose={requestClose}
        onSelectSlide={handleHudSelectSlide}
        onStepStation={handleStepStation}
        project={activeProject}
        stationCount={MOSS_STATION_COUNT}
      />
    </div>
  );
};
