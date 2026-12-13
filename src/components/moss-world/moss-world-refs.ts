import { useState } from "react";
import { getDefaultMossCamera, type MossCamera } from "@/lib/moss-floor";
import type { MossProjectSlide } from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";
import type {
  MossGlassLens,
  MossRenderer,
  MossRenderMode,
  MossSlideSource,
  MossTransitionState,
} from "./moss-renderer-types";
import { computeAscentZ } from "./moss-world-environment";
import type { MossWorldProps } from "./moss-world-props";

const ref = <T>(current: T) => ({ current });

/** A sideways drag paging the projects (`moss-world-swipe.ts`). */
interface MossSwipeState {
  active: boolean;
  lastMs: number;
  offsetPx: number;
  origin: number;
  shown: [MossSlideSource | null, MossSlideSource | null];
  velocity: number;
}

const createRefs = (
  props: MossWorldProps,
  deskHidden: boolean,
  safeInitialIndex: number,
  night: boolean
) => {
  const width =
    typeof window === "undefined" ? 1440 : Math.max(1, window.innerWidth);
  const height =
    typeof window === "undefined" ? 900 : Math.max(1, window.innerHeight);
  const initialCamera = getDefaultMossCamera(width, height);
  return {
    activeIndexRef: ref(safeInitialIndex),
    activePointersRef: ref(new Map<number, { x: number; y: number }>()),
    ambientDeadlineRef: ref<number | null>(null),
    ascentNotifiedRef: ref(deskHidden),
    backButtonRef: ref<HTMLButtonElement | null>(null),
    dockRef: ref<HTMLElement | null>(null),
    backHoverCurRef: ref(0),
    backHoverTargetRef: ref(0),
    backPressCurRef: ref(0),
    backPressTargetRef: ref(0),
    canvasRef: ref<HTMLCanvasElement | null>(null),
    canvasWindowRef: ref(props.canvasWindow),
    closingRef: ref<boolean>(false),
    currentCameraRef: ref<MossCamera>(initialCamera),
    descentLampSyncedRef: ref(false),
    descentOriginRef: ref({ x: 46, y: 46 }),
    deskHiddenRef: ref(deskHidden),
    dragStateRef: ref<{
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
    }),
    fallbackScreenRef: ref<HTMLDivElement | null>(null),
    firstFrameSentRef: ref<boolean>(false),
    flightBackLensRef: ref({
      dy: 0,
      originX: 0,
      originY: 0,
      scale: 1,
      visible: false,
    }),
    flightHeightRef: ref(deskHidden ? 1 : 0),
    glassLensesRef: ref<[MossGlassLens | null, MossGlassLens | null]>([
      null,
      null,
    ]),
    hudCardRef: ref<HTMLElement | null>(null),
    imageCacheRef: ref(new Map<string, HTMLImageElement | ImageBitmap>()),
    lastDtRef: ref(1 / 60),
    lastFrameMsRef: ref<number | null>(null),
    meadowRippleRef: ref<{
      startedAtSec: number;
      strength: number;
      x: number;
      y: number;
    } | null>(null),
    mountedAtRef: ref(performance.now()),
    nightRef: ref(night),
    onAscentCompleteRef: ref(props.onAscentComplete),
    onDescentStartRef: ref(props.onDescentStart),
    onFirstFrameRef: ref(props.onFirstFrame),
    onRequestCloseRef: ref(props.onRequestClose),
    pendingSlideDirectionRef: ref(0),
    pointerBrushRef: ref<{
      active: boolean;
      lastMoveAtMs: number;
      velX: number;
      velY: number;
      worldX: number;
      worldY: number;
    }>({
      active: false,
      lastMoveAtMs: 0,
      velX: 0,
      velY: 0,
      worldX: -10_000,
      worldY: -10_000,
    }),
    pointerCurrentRef: ref({ x: 0, y: 0 }),
    pointerTargetRef: ref({ x: 0, y: 0 }),
    presentedSlideRef: ref<{
      slide: MossProjectSlide;
      source: MossSlideSource;
    } | null>(null),
    previousSlideSourceRef: ref<MossSlideSource | null>(null),
    rafIdRef: ref<number | null>(null),
    rendererRef: ref<MossRenderer | null>(null),
    renderModeRef: ref<MossRenderMode>("ascii"),
    slideAnimStartRef: ref<number | null>(null),
    slideDirRef: ref(0),
    slideFromRef: ref(0),
    slideIndicesRef: ref<number[]>(mossProjects.map(() => 0)),
    slideMixRef: ref(1),
    screenRef: ref<HTMLDivElement | null>(null),
    stageRef: ref<HTMLDivElement | null>(null),
    swipeRef: ref<MossSwipeState>({
      active: false,
      lastMs: 0,
      offsetPx: 0,
      origin: safeInitialIndex,
      shown: [null, null],
      velocity: 0,
    }),
    targetCameraRef: ref<MossCamera>(initialCamera),
    timeSecondsRef: ref(0),
    transitionPhaseRef: ref<"ascent" | "open" | "descent">(
      deskHidden ? "open" : "ascent"
    ),
    transitionStartMsRef: ref<number | null>(null),
    transitionStateRef: ref<MossTransitionState>(
      deskHidden
        ? {
            ascentZ: 0,
            cloudRush: 0,
            ipadExtraPitch: 0,
            ipadOffsetX: 0,
            ipadOffsetY: 0,
            ipadOpacity: 1,
            ipadScale: 1,
            skyProgress: 1,
          }
        : {
            ascentZ: computeAscentZ(0),
            cloudRush: 0,
            ipadExtraPitch: -0.18,
            ipadOffsetX: -580 * (Math.exp(1.65) - 1),
            ipadOffsetY: -36 * (Math.exp(1.65) - 1),
            ipadOpacity: 0,
            ipadScale: Math.exp(1.65),
            skyProgress: 0,
          }
    ),
    videoCacheRef: ref(new Map<string, HTMLVideoElement>()),
  };
};

export type MossWorldRefs = ReturnType<typeof createRefs>;

export const useMossWorldRefs = (
  props: MossWorldProps,
  deskHidden: boolean,
  safeInitialIndex: number,
  night: boolean
): MossWorldRefs => {
  const [refs] = useState(() =>
    createRefs(props, deskHidden, safeInitialIndex, night)
  );
  refs.canvasWindowRef.current = props.canvasWindow;
  refs.onAscentCompleteRef.current = props.onAscentComplete;
  refs.onDescentStartRef.current = props.onDescentStart;
  refs.onFirstFrameRef.current = props.onFirstFrame;
  refs.onRequestCloseRef.current = props.onRequestClose;
  refs.deskHiddenRef.current = deskHidden;
  return refs;
};
