import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { pauseLamp } from "@/components/lighting/desk-lamp";
import {
  clampMossCamera,
  getDefaultMossCamera,
  type MossCamera,
  panMossCameraByScreenDelta,
  zoomMossCameraAtPoint,
} from "@/lib/moss-floor";
import {
  clampSlideIndex,
  clampStationIndex,
  formatGlowRgbCss,
  MOSS_STATION_COUNT,
  type MossProjectSlide,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { tw } from "@/lib/utils";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossHud } from "./moss-hud";
import {
  createMossRenderer,
  type MossGlassLens,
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

/** Window after mount during which a landing floor map refreshes the sweep texture. */
const ASSET_CAPTURE_WINDOW_MS = 2500;
/** Critically-damped exponential glide rate (1/s) for smooth zero-overshoot zoom & reset. */
const CAMERA_LERP_RATE = 18;
/** Settle tolerance for camera zoom/center and pointer parallax. */
const SETTLE_EPSILON = 0.0005;
const CENTER_SETTLE_EPSILON = 0.05;
/** Pointer parallax exponential smoothing rate (1/s). */
const POINTER_LERP_RATE = 10;
/** Slide / project crossfade duration in milliseconds. */
const SLIDE_MIX_DURATION_MS = 280;
/** Wheel zoom sensitivity (exp(-deltaY * sensitivity)). */
const WHEEL_ZOOM_SENSITIVITY = 0.0014;
/** Multiplier for macOS/Chrome trackpad ctrl+wheel pinch deltas. */
const PINCH_WHEEL_MULTIPLIER = 3.0;
/** Pointer drag threshold (CSS px) distinguishing a pan drag from a tap/click. */
const DRAG_THRESHOLD_PX = 5;
/** Keyboard zoom step multiplier. */
const KEYBOARD_ZOOM_FACTOR = 1.25;
/** Double-click screen inspection zoom level. */
const DOUBLE_CLICK_INSPECT_ZOOM = 1.65;
/** Line height fallback when converting DOM_DELTA_LINE wheel events. */
const WHEEL_LINE_PX = 16;
/** Maximum WebGPU canvas DPR for crisp yet fluid 120Hz rendering. */
const MAX_STAGE_DPR = 2;
/** Window after mount during which a late-decoding initial slide refreshes the sweep texture. */
const INITIAL_CAPTURE_WINDOW_MS = 600;
/** HUD card & Back button corner radii matching CSS `rounded-[28px]` & `h-11 w-11 rounded-full`. */
const HUD_CARD_RADIUS_PX = 28;
const BACK_BUTTON_RADIUS_PX = 22;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const getViewportSize = (): { height: number; width: number } =>
  typeof window === "undefined"
    ? { height: 900, width: 1440 }
    : {
        height: Math.max(1, window.innerHeight),
        width: Math.max(1, window.innerWidth),
      };

const normalizeWheelDeltaY = (event: WheelEvent, vh: number): number => {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaY * WHEEL_LINE_PX;
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaY * vh;
  }
  return event.deltaY;
};

let warmedImages = false;

/**
 * Lightly prewarms project slide images on hover so the first project's screen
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
  const [isDragging, setIsDragging] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hudCardRef = useRef<HTMLElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const fallbackScreenRef = useRef<HTMLDivElement>(null);

  const rendererRef = useRef<MossRenderer | null>(null);
  const activeIndexRef = useRef(safeInitialIndex);
  const slideIndicesRef = useRef<number[]>(mossProjects.map(() => 0));
  const previousSlideSourceRef = useRef<MossSlideSource | null>(null);

  // Camera, glass lenses & animation state stored in refs for zero-churn 120Hz rAF.
  const initialCamera = (() => {
    const { height, width } = getViewportSize();
    return getDefaultMossCamera(width, height);
  })();
  const currentCameraRef = useRef<MossCamera>(initialCamera);
  const targetCameraRef = useRef<MossCamera>(initialCamera);
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const glassLensesRef = useRef<[MossGlassLens | null, MossGlassLens | null]>([
    null,
    null,
  ]);
  const slideMixRef = useRef(1);
  const slideDirRef = useRef(0);
  const slideAnimStartRef = useRef<number | null>(null);
  const timeSecondsRef = useRef(0);
  const lastFrameMsRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const mountedAtRef = useRef(performance.now());
  const firstFrameSentRef = useRef<boolean>(false);
  const closingRef = useRef<boolean>(false);
  const deskHiddenRef = useRef<boolean>(deskHidden);
  deskHiddenRef.current = deskHidden;

  // Pointer drag / multi-touch pinch tracking.
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const dragStateRef = useRef<{
    active: boolean;
    button: number;
    moved: boolean;
    pointerId: number;
    travel: number;
  }>({
    active: false,
    button: 0,
    moved: false,
    pointerId: -1,
    travel: 0,
  });

  // Media caches for all 9 projects.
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

  const buildSlideSource = useCallback(
    (projectIndex: number, slide: MossProjectSlide): MossSlideSource => {
      const project = mossProjects[projectIndex] ?? mossProjects[0];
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

  const pushActiveMedia = useCallback(
    (previous?: MossSlideSource | null) => {
      const renderer = rendererRef.current;
      const projectIndex = activeIndexRef.current;
      const project = mossProjects[projectIndex];
      if (!(renderer && project)) {
        return;
      }
      const slideIndex = clampSlideIndex(
        slideIndicesRef.current[projectIndex] ?? 0,
        project.slides.length
      );
      const slide = project.slides[slideIndex];
      if (!slide) {
        return;
      }
      const current = buildSlideSource(projectIndex, slide);
      const prev =
        previous === undefined ? previousSlideSourceRef.current : previous;
      renderer.setActiveMedia(current, prev);
    },
    [buildSlideSource]
  );

  const measureGlassLenses = useCallback(() => {
    const hudEl = hudCardRef.current;
    const backEl = backButtonRef.current;

    const toLens = (
      el: Element | null,
      cornerRadius: number,
      bevelWidth: number,
      refractStrength: number
    ): MossGlassLens | null => {
      if (!el) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) {
        return null;
      }
      return {
        bevelWidth,
        cornerRadius,
        height: rect.height,
        refractStrength,
        width: rect.width,
        x: rect.left,
        y: rect.top,
      };
    };

    glassLensesRef.current = [
      toLens(hudEl, HUD_CARD_RADIUS_PX, 32, 46),
      toLens(backEl, BACK_BUTTON_RADIUS_PX, 16, 28),
    ];
  }, []);

  const getFrameState = useCallback(
    (includeLenses = deskHiddenRef.current): MossRenderFrameState => ({
      camera: currentCameraRef.current,
      glassLenses: includeLenses ? glassLensesRef.current : [null, null],
      pointerX: pointerCurrentRef.current.x,
      pointerY: pointerCurrentRef.current.y,
      slideDir: slideDirRef.current,
      slideMix: slideMixRef.current,
      timeSeconds: timeSecondsRef.current,
    }),
    []
  );

  // Synchronize video playback: play only when the active project's active slide is a video.
  const syncVideoPlayback = useCallback((): boolean => {
    let anyPlaying = false;
    const currentIdx = activeIndexRef.current;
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
  }, []);

  // Forward a fresh captured bitmap to the entering Sweep wave (only while still in flight).
  const captureForSweep = useCallback(() => {
    const renderer = rendererRef.current;
    const notify = onFirstFrameRef.current;
    if (!(renderer && notify) || deskHiddenRef.current) {
      return;
    }
    renderer
      .captureFrameBitmap(getFrameState(false))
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

  useEffect(() => {
    if (deskHidden) {
      measureGlassLenses();
    }
    wakeLoop();
  }, [deskHidden, measureGlassLenses, wakeLoop]);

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
    const { height: vh, width: vw } = getViewportSize();

    // Advance camera smoothly toward target with critically-damped glide (zero overshoot).
    if (reduced) {
      currentCameraRef.current = clampMossCamera(
        targetCameraRef.current,
        vw,
        vh
      );
      pointerCurrentRef.current.x = 0;
      pointerCurrentRef.current.y = 0;
      slideMixRef.current = 1;
      slideDirRef.current = 0;
      slideAnimStartRef.current = null;
    } else {
      const cur = currentCameraRef.current;
      const tgt = targetCameraRef.current;
      const dZoom = tgt.zoom - cur.zoom;
      const dCx = tgt.centerX - cur.centerX;
      const dCy = tgt.centerY - cur.centerY;

      if (
        Math.abs(dZoom) < SETTLE_EPSILON &&
        Math.abs(dCx) < CENTER_SETTLE_EPSILON &&
        Math.abs(dCy) < CENTER_SETTLE_EPSILON
      ) {
        currentCameraRef.current = clampMossCamera(tgt, vw, vh);
      } else {
        const camLerp = 1 - Math.exp(-CAMERA_LERP_RATE * dt);
        currentCameraRef.current = clampMossCamera(
          {
            centerX: cur.centerX + dCx * camLerp,
            centerY: cur.centerY + dCy * camLerp,
            zoom: cur.zoom + dZoom * camLerp,
          },
          vw,
          vh
        );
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

      // Advance slide / project crossfade & horizontal glide.
      if (slideAnimStartRef.current !== null) {
        const raw = clamp(
          (now - slideAnimStartRef.current) / SLIDE_MIX_DURATION_MS,
          0,
          1
        );
        slideMixRef.current = raw * raw * (3 - 2 * raw);
        if (raw >= 1) {
          slideAnimStartRef.current = null;
          slideDirRef.current = 0;
        }
      }
    }

    const videoPlaying = syncVideoPlayback();

    const renderer = rendererRef.current;
    if (renderer) {
      renderer.render(getFrameState());
      if (!firstFrameSentRef.current) {
        firstFrameSentRef.current = true;
        captureForSweep();
      }
    }

    const cur = currentCameraRef.current;
    const tgt = targetCameraRef.current;
    const isSettled =
      Math.abs(tgt.zoom - cur.zoom) < SETTLE_EPSILON &&
      Math.abs(tgt.centerX - cur.centerX) < CENTER_SETTLE_EPSILON &&
      Math.abs(tgt.centerY - cur.centerY) < CENTER_SETTLE_EPSILON &&
      Math.abs(pointerTargetRef.current.x - pointerCurrentRef.current.x) <
        SETTLE_EPSILON &&
      Math.abs(pointerTargetRef.current.y - pointerCurrentRef.current.y) <
        SETTLE_EPSILON &&
      slideAnimStartRef.current === null &&
      !videoPlaying &&
      !(renderer?.animated ?? false);

    if (isSettled) {
      lastFrameMsRef.current = null;
      return;
    }

    rafIdRef.current = requestAnimationFrame((nextNow) =>
      tickRef.current(nextNow)
    );
  };

  // Re-measure HUD & Back button rects synchronously whenever project/slide layout changes.
  const activeSlideForEffect = slideIndices[activeIndex] ?? 0;
  useLayoutEffect(() => {
    void activeIndex;
    void activeSlideForEffect;
    measureGlassLenses();
    wakeLoop();
  }, [activeIndex, activeSlideForEffect, measureGlassLenses, wakeLoop]);

  // Observe HUD card & Back button resizes so GPU Liquid Glass lenses stay pixel-locked.
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      measureGlassLenses();
      wakeLoop();
    });
    if (hudCardRef.current) {
      observer.observe(hudCardRef.current);
    }
    if (backButtonRef.current) {
      observer.observe(backButtonRef.current);
    }
    return () => observer.disconnect();
  }, [measureGlassLenses, wakeLoop]);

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
      const { height: vh, width: vw } = getViewportSize();
      targetCameraRef.current = clampMossCamera(
        targetCameraRef.current,
        vw,
        vh
      );
      currentCameraRef.current = clampMossCamera(
        currentCameraRef.current,
        vw,
        vh
      );
      measureGlassLenses();
      const dpr = Math.min(MAX_STAGE_DPR, window.devicePixelRatio || 1);
      rendererRef.current?.resize(vw, vh, dpr);
      wakeLoop();
    };

    createMossRenderer(canvas, abortController.signal, {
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
        const { height: vh, width: vw } = getViewportSize();
        const dpr = Math.min(MAX_STAGE_DPR, window.devicePixelRatio || 1);
        renderer.resize(vw, vh, dpr);
        measureGlassLenses();
        pushActiveMedia(null);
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
  }, [measureGlassLenses, pushActiveMedia, wakeLoop]);

  // Preload all 9 project images & videos and feed active media into MossRenderer as they decode.
  useEffect(() => {
    let cancelled = false;
    const imageCache = imageCacheRef.current;
    const videoCache = videoCacheRef.current;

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
          if (projectIndex === activeIndexRef.current) {
            pushActiveMedia();
            wakeLoop();
            if (
              projectIndex === safeInitialIndex &&
              performance.now() - mountedAtRef.current <
                INITIAL_CAPTURE_WINDOW_MS &&
              rendererRef.current
            ) {
              measureGlassLenses();
              rendererRef.current.render(getFrameState());
              captureForSweep();
            }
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
        if (projectIndex === activeIndexRef.current) {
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
      for (const bitmap of ownedBitmapsRef.current) {
        bitmap.close();
      }
      ownedBitmapsRef.current = [];
      imageCache.clear();
    };
  }, [
    captureForSweep,
    getFrameState,
    measureGlassLenses,
    pushActiveMedia,
    safeInitialIndex,
    syncVideoPlayback,
    wakeLoop,
  ]);

  // Switch active project on the single iPad Pro with smooth iPadOS glide & crossfade.
  const selectProject = useCallback(
    (nextIndex: number, directionHint?: number) => {
      const clamped = clampStationIndex(nextIndex, MOSS_STATION_COUNT);
      const prevIdx = activeIndexRef.current;
      if (clamped === prevIdx) {
        return;
      }

      const prevProject = mossProjects[prevIdx];
      const prevSlideIdx = prevProject
        ? clampSlideIndex(
            slideIndicesRef.current[prevIdx] ?? 0,
            prevProject.slides.length
          )
        : 0;
      const prevSlide = prevProject?.slides[prevSlideIdx];
      const prevSource = prevSlide
        ? buildSlideSource(prevIdx, prevSlide)
        : null;
      previousSlideSourceRef.current = prevSource;

      activeIndexRef.current = clamped;
      setActiveIndex(clamped);

      if (prefersReducedMotion()) {
        slideMixRef.current = 1;
        slideDirRef.current = 0;
        slideAnimStartRef.current = null;
      } else {
        slideMixRef.current = 0;
        if (directionHint === undefined) {
          slideDirRef.current = clamped > prevIdx ? 1 : -1;
        } else {
          slideDirRef.current = Math.sign(directionHint);
        }
        slideAnimStartRef.current = performance.now();
      }

      pushActiveMedia(prevSource);
      syncVideoPlayback();
      wakeLoop();
    },
    [buildSlideSource, pushActiveMedia, syncVideoPlayback, wakeLoop]
  );

  const handleStepProject = useCallback(
    (delta: number) => {
      const next = stepStationIndex(
        activeIndexRef.current,
        delta,
        MOSS_STATION_COUNT
      );
      selectProject(next, delta);
    },
    [selectProject]
  );

  // Switch slide within the active project with smooth crossfade & glide.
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
      const prevSlideIdx = slideIndicesRef.current[projectIndex] ?? 0;
      if (clampedSlide === prevSlideIdx) {
        return;
      }

      const prevSlide = project.slides[prevSlideIdx];
      const prevSource = prevSlide
        ? buildSlideSource(projectIndex, prevSlide)
        : null;
      previousSlideSourceRef.current = prevSource;

      const updated = [...slideIndicesRef.current];
      updated[projectIndex] = clampedSlide;
      slideIndicesRef.current = updated;
      setSlideIndices(updated);

      if (prefersReducedMotion()) {
        slideMixRef.current = 1;
        slideDirRef.current = 0;
        slideAnimStartRef.current = null;
      } else {
        slideMixRef.current = 0;
        slideDirRef.current = clampedSlide > prevSlideIdx ? 1 : -1;
        slideAnimStartRef.current = performance.now();
      }

      pushActiveMedia(prevSource);
      syncVideoPlayback();
      wakeLoop();
    },
    [buildSlideSource, pushActiveMedia, syncVideoPlayback, wakeLoop]
  );

  const handleHudSelectSlide = useCallback(
    (slideIndex: number) => {
      selectSlide(activeIndexRef.current, slideIndex);
    },
    [selectSlide]
  );

  const resetCamera = useCallback(() => {
    const { height: vh, width: vw } = getViewportSize();
    const def = getDefaultMossCamera(vw, vh);
    targetCameraRef.current = def;
    if (prefersReducedMotion()) {
      currentCameraRef.current = def;
    }
    wakeLoop();
  }, [wakeLoop]);

  const zoomAtPoint = useCallback(
    (nextZoom: number, cursorX: number, cursorY: number) => {
      const { height: vh, width: vw } = getViewportSize();
      const next = zoomMossCameraAtPoint(
        targetCameraRef.current,
        nextZoom,
        cursorX,
        cursorY,
        vw,
        vh
      );
      targetCameraRef.current = next;
      if (prefersReducedMotion()) {
        currentCameraRef.current = next;
      }
      wakeLoop();
    },
    [wakeLoop]
  );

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
          .captureFrameBitmap(getFrameState(false))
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

  // Global keyboard shortcuts: Escape closes, arrows step, 1-9 jump, +/- zoom, 0 resets.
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
        const { height: vh, width: vw } = getViewportSize();
        zoomAtPoint(
          targetCameraRef.current.zoom * KEYBOARD_ZOOM_FACTOR,
          vw / 2,
          vh / 2
        );
        return;
      }
      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        const { height: vh, width: vw } = getViewportSize();
        zoomAtPoint(
          targetCameraRef.current.zoom / KEYBOARD_ZOOM_FACTOR,
          vw / 2,
          vh / 2
        );
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        resetCamera();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    handleStepProject,
    requestClose,
    resetCamera,
    selectProject,
    zoomAtPoint,
  ]);

  const hitTestScreenPoint = useCallback(
    (clientX: number, clientY: number): boolean => {
      const { height: vh, width: vw } = getViewportSize();
      const renderer = rendererRef.current;
      if (renderer) {
        return (
          renderer.hitTestScreen(
            clientX / vw,
            clientY / vh,
            getFrameState()
          ) !== null
        );
      }
      const fallbackScreen = fallbackScreenRef.current;
      if (!fallbackScreen) {
        return false;
      }
      const rect = fallbackScreen.getBoundingClientRect();
      return (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      );
    },
    [getFrameState]
  );

  // Interactive stage: wheel/pinch focal-point zoom, click-drag 1:1 pan, screen tap & dblclick.
  useEffect(() => {
    const stage = stageRef.current;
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
      zoomAtPoint(
        targetCameraRef.current.zoom * factor,
        event.clientX,
        event.clientY
      );
    };

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic test events may not have an active browser pointer.
      }
      if (activePointersRef.current.size === 1) {
        dragStateRef.current = {
          active: true,
          button: event.button,
          moved: false,
          pointerId: event.pointerId,
          travel: 0,
        };
      } else {
        // Two-finger pinch cancels single-tap detection.
        dragStateRef.current.moved = true;
      }
    };

    const handlePointerMove = (event: globalThis.PointerEvent) => {
      const { height: vh, width: vw } = getViewportSize();
      pointerTargetRef.current = {
        x: clamp((event.clientX / vw) * 2 - 1, -1, 1),
        y: clamp((event.clientY / vh) * 2 - 1, -1, 1),
      };
      wakeLoop();

      const pointers = activePointersRef.current;
      const prev = pointers.get(event.pointerId);

      if (prev && pointers.size >= 2) {
        // Multi-touch pinch-to-zoom + midpoint pan.
        const entries = Array.from(pointers.entries());
        const [idA, ptA] = entries[0];
        const [idB, ptB] = entries[1];
        const oldMidX = (ptA.x + ptB.x) / 2;
        const oldMidY = (ptA.y + ptB.y) / 2;
        const oldDist = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);

        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const nextA =
          idA === event.pointerId
            ? { x: event.clientX, y: event.clientY }
            : ptA;
        const nextB =
          idB === event.pointerId
            ? { x: event.clientX, y: event.clientY }
            : ptB;
        const newMidX = (nextA.x + nextB.x) / 2;
        const newMidY = (nextA.y + nextB.y) / 2;
        const newDist = Math.hypot(nextB.x - nextA.x, nextB.y - nextA.y);

        let nextCam = panMossCameraByScreenDelta(
          currentCameraRef.current,
          newMidX - oldMidX,
          newMidY - oldMidY,
          vw,
          vh
        );
        if (oldDist > 4 && newDist > 4) {
          nextCam = zoomMossCameraAtPoint(
            nextCam,
            nextCam.zoom * (newDist / oldDist),
            newMidX,
            newMidY,
            vw,
            vh
          );
        }
        currentCameraRef.current = nextCam;
        targetCameraRef.current = nextCam;
        dragStateRef.current.moved = true;
        setIsDragging(true);
        wakeLoop();
        return;
      }

      if (
        prev &&
        dragStateRef.current.active &&
        dragStateRef.current.pointerId === event.pointerId
      ) {
        const dx = event.clientX - prev.x;
        const dy = event.clientY - prev.y;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        dragStateRef.current.travel += Math.hypot(dx, dy);

        if (dragStateRef.current.travel >= DRAG_THRESHOLD_PX) {
          dragStateRef.current.moved = true;
          setIsDragging(true);
          const nextCam = panMossCameraByScreenDelta(
            currentCameraRef.current,
            dx,
            dy,
            vw,
            vh
          );
          currentCameraRef.current = nextCam;
          targetCameraRef.current = nextCam;
          wakeLoop();
        }
        return;
      }

      const overScreen = hitTestScreenPoint(event.clientX, event.clientY);
      setIsHoveringScreen((current) =>
        current === overScreen ? current : overScreen
      );
    };

    const finishPointer = (
      event: globalThis.PointerEvent,
      cancelled: boolean
    ) => {
      const wasPrimaryTap =
        !cancelled &&
        dragStateRef.current.active &&
        dragStateRef.current.pointerId === event.pointerId &&
        !dragStateRef.current.moved &&
        dragStateRef.current.travel < DRAG_THRESHOLD_PX &&
        (event.pointerType !== "mouse" || dragStateRef.current.button === 0);

      activePointersRef.current.delete(event.pointerId);
      if (stage.hasPointerCapture?.(event.pointerId)) {
        try {
          stage.releasePointerCapture(event.pointerId);
        } catch {
          // Ignore release errors on detached pointers.
        }
      }

      if (activePointersRef.current.size === 0) {
        dragStateRef.current.active = false;
        dragStateRef.current.pointerId = -1;
        setIsDragging(false);
      }

      if (!wasPrimaryTap) {
        return;
      }

      if (hitTestScreenPoint(event.clientX, event.clientY)) {
        const idx = activeIndexRef.current;
        const project = mossProjects[idx];
        if (!project) {
          return;
        }
        if (project.slides.length > 1) {
          const currentSlide = slideIndicesRef.current[idx] ?? 0;
          selectSlide(
            idx,
            wrapSlideIndex(currentSlide + 1, project.slides.length)
          );
        } else {
          setTapPulse((count) => count + 1);
          window.open(project.primaryLink.url, "_blank", "noopener,noreferrer");
        }
      }
    };

    const handlePointerUp = (event: globalThis.PointerEvent) =>
      finishPointer(event, false);
    const handlePointerCancel = (event: globalThis.PointerEvent) =>
      finishPointer(event, true);

    const handlePointerLeave = () => {
      if (activePointersRef.current.size === 0) {
        pointerTargetRef.current = { x: 0, y: 0 };
        setIsHoveringScreen(false);
        wakeLoop();
      }
    };

    const handleDoubleClick = (event: globalThis.MouseEvent) => {
      if (hitTestScreenPoint(event.clientX, event.clientY)) {
        if (targetCameraRef.current.zoom > 1.35) {
          resetCamera();
        } else {
          zoomAtPoint(DOUBLE_CLICK_INSPECT_ZOOM, event.clientX, event.clientY);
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
  }, [hitTestScreenPoint, resetCamera, selectSlide, wakeLoop, zoomAtPoint]);

  const activeProject = mossProjects[activeIndex] ?? mossProjects[0];
  const activeSlideIndex = clampSlideIndex(
    slideIndices[activeIndex] ?? 0,
    activeProject.slides.length
  );
  const activeSlide =
    activeProject.slides[activeSlideIndex] ?? activeProject.slides[0];

  let stageCursorClass = "cursor-grab";
  if (isDragging) {
    stageCursorClass = "cursor-grabbing";
  } else if (isHoveringScreen) {
    stageCursorClass = "cursor-pointer";
  }

  return (
    <div
      aria-label="Moss World"
      aria-modal="true"
      className="absolute inset-0 overflow-hidden bg-[#07110b]"
      data-moss-world=""
      role="dialog"
    >
      {/* 120Hz WebGPU 3-Pass Moss World + Native Liquid Glass Lens surface */}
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
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 pb-36 md:pb-16"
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
            <div className="aspect-[4/3] w-full overflow-hidden rounded-[18px] bg-[#040507]">
              {activeSlide.kind === "video" ? (
                <video
                  autoPlay
                  className="h-full w-full object-contain"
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
                  className="h-full w-full object-contain"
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

      {/* Full-viewport interactive wheel-zoom & click-drag pan stage */}
      <div
        className={tw(
          "absolute inset-0 z-10 touch-none select-none",
          stageCursorClass
        )}
        data-moss-stage=""
        ref={stageRef}
      />

      {/* Liquid Glass HUD card (with 9-project dock) & Back button */}
      <MossHud
        activeIndex={activeIndex}
        activeSlideIndex={activeSlideIndex}
        backButtonRef={backButtonRef}
        hudCardRef={hudCardRef}
        isFallback={isFallback}
        onClose={requestClose}
        onSelectProject={selectProject}
        onSelectSlide={handleHudSelectSlide}
        onStepProject={handleStepProject}
        projects={mossProjects}
        uiVisible={deskHidden || isFallback}
      />
    </div>
  );
};
