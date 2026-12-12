import type { MutableRefObject } from "react";
import type { BoardGlow, FolderMaterial, FolderOptics } from "@/cards/registry";
import { FOLDER_CANVAS_MARGIN, FOLDER_SHAPE_SIZE } from "@/lib/folder-shape";
import {
  getFrameTransformCache,
  isLampSceneHidden,
  wakeLamp,
} from "./desk-lamp";
import { getLiveCasterHeight } from "./desk-proxies";
import type {
  FolderCardPreview,
  FolderLogoInput,
  FolderSurface,
} from "./folder-renderer";
import {
  isLampVisible,
  LAMP_LIFT,
  LAMP_SHADOW_ATTRIBUTE,
  screenBounds,
} from "./lamp-shadows";
import { easeToward, LATE_FADE_MS, POSE_SETTLE_MS } from "./lit-folder-support";
import { runNearDeskSurface } from "./near-desk-surface";

export type FolderReadiness = "fading" | "pending" | "ready";

export interface FolderRunInput {
  activeUntilRef: MutableRefObject<number>;
  boardBase: string | undefined;
  canvas: HTMLCanvasElement;
  element: HTMLElement;
  glows: BoardGlow[] | undefined;
  hasOptics: boolean;
  logoFinish: FolderLogoInput["finish"] | undefined;
  logoRect: FolderLogoInput["rect"] | undefined;
  logoSrc: string | undefined;
  material: FolderMaterial;
  onReadyChangeRef: MutableRefObject<((ready: boolean) => void) | undefined>;
  opticsRef: MutableRefObject<FolderOptics | undefined>;
  pattern: "grid" | undefined;
  previewsRef: MutableRefObject<readonly FolderCardPreview[]>;
  setReady: (readiness: FolderReadiness) => void;
  targetBulgeRef: MutableRefObject<number>;
  tint: string | undefined;
}

/** Starts the folder's lit surface and returns its teardown. */
export const startLitFolder = ({
  activeUntilRef,
  boardBase,
  canvas,
  element,
  glows,
  hasOptics,
  logoFinish,
  logoRect,
  logoSrc,
  material,
  onReadyChangeRef,
  opticsRef,
  pattern,
  previewsRef,
  setReady,
  targetBulgeRef,
  tint,
}: FolderRunInput) => {
  const size = {
    height: element.offsetHeight || FOLDER_SHAPE_SIZE.height,
    width: element.offsetWidth || FOLDER_SHAPE_SIZE.width,
  };
  const seed = { x: Math.random() * 400, y: Math.random() * 400 };
  const stackRootEl = element.closest<HTMLElement>("[data-card-stack-id]");
  const coverRepulsionEl = element.closest<HTMLElement>(
    "[data-repulsion-card-id]"
  );
  let bulge = targetBulgeRef.current;
  let poseRevision = 0;
  let settleUntil = 0;
  let attached: FolderSurface | null = null;
  let handOffTimer = 0;

  const readReceiverHeight = () => {
    const caster = element.closest<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`);
    const base = caster
      ? (Number(caster.getAttribute(LAMP_SHADOW_ATTRIBUTE)) || 0) + 3
      : LAMP_LIFT.card + 3;
    return getLiveCasterHeight(caster, base);
  };

  const cleanup = runNearDeskSurface({
    attach: async (signal) => {
      const { attachFolder } = await import("./folder-renderer");
      const surface = await attachFolder({
        canvas,
        cardPreviews: previewsRef.current,
        coverRepulsionEl,
        glows: glows ?? [],
        logo:
          logoSrc && logoFinish && logoRect
            ? { finish: logoFinish, rect: logoRect, src: logoSrc }
            : null,
        material,
        optics: opticsRef.current ?? null,
        pattern,
        signal,
        size,
        stackRootEl,
      });
      attached = surface;
      return surface;
    },
    canvases: 1,
    draw: (surface, view) => {
      surface.render({
        boardBase,
        bulge,
        height: view.height,
        intensity: view.intensity,
        light: view.light,
        nocturne: view.nocturne,
        nocturneGlow: view.nocturneGlow,
        pixelHeight: Math.round(
          (view.height + FOLDER_CANVAS_MARGIN * 2) * view.pixelScale
        ),
        pixelWidth: Math.round(
          (view.width + FOLDER_CANVAS_MARGIN * 2) * view.pixelScale
        ),
        receiverZ: readReceiverHeight(),
        rig: view.rig,
        seed,
        shadows: view.shadows,
        tint,
        viewCenter: view.viewCenter,
        width: view.width,
      });
    },
    element,
    holdsEntrance: true,
    label: "Folder lighting",
    motionScale: hasOptics ? 1 : 0.5,
    overhang: FOLDER_CANVAS_MARGIN,
    onFail: () => {
      setReady("pending");
      onReadyChangeRef.current?.(false);
    },
    onReady: () => {
      // While the first view is hidden the swap is unseen; later, the cover
      // keeps its CSS look only if the fading glass could be seen.
      if (
        isLampSceneHidden() ||
        !isLampVisible(screenBounds(element, getFrameTransformCache()), 0)
      ) {
        setReady("ready");
        onReadyChangeRef.current?.(true);
        return;
      }
      setReady("fading");
      handOffTimer = window.setTimeout(
        () => onReadyChangeRef.current?.(true),
        LATE_FADE_MS
      );
    },
    receiverHeight: readReceiverHeight,
    step: (elapsed) => {
      const now = performance.now();
      bulge = easeToward(bulge, targetBulgeRef.current, elapsed);
      if (attached?.syncLiveCards()) {
        poseRevision += 1;
        settleUntil = Math.max(settleUntil, now + POSE_SETTLE_MS);
        wakeLamp();
      } else if (
        bulge !== targetBulgeRef.current ||
        now < activeUntilRef.current ||
        now < settleUntil
      ) {
        wakeLamp();
      }
      return [bulge, poseRevision];
    },
    warmOffscreen: true,
  });

  return () => {
    attached = null;
    cleanup();
    window.clearTimeout(handOffTimer);
    setReady("pending");
    onReadyChangeRef.current?.(false);
  };
};
