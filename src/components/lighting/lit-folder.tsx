import { useAtomValue } from "jotai";
import { createContext, useEffect, useRef, useState } from "react";
import type { BoardGlow, FolderMaterial, FolderOptics } from "@/cards/registry";
import { deskLampAtom } from "@/context/atoms";
import { FOLDER_CANVAS_MARGIN, FOLDER_SHAPE_SIZE } from "@/lib/folder-shape";
import { isLampSceneHidden, wakeLamp } from "./desk-lamp";
import { getLiveCasterHeight } from "./desk-proxies";
import { holdFolderReadiness } from "./folder-readiness";
import type {
  FolderCardPreview,
  FolderLogoInput,
  FolderSurface,
} from "./folder-renderer";
import { LAMP_LIFT, LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";
import { runLitSurface } from "./lit-surface";

/**
 * True when a transmissive folder's WebGPU cover has drawn its first frame and
 * owns the frosted surface + logo, so `CoverCard` / `FolderCoverCard` hide
 * their CSS board while keeping foreground DOM text and labels sharp at `z-20`.
 */
export const FolderSurfaceReadyContext = createContext(false);

interface FolderLightingProps {
  boardBase?: string;
  cardPreviews?: readonly FolderCardPreview[];
  glows?: BoardGlow[];
  isExpanded?: boolean;
  isPeeking?: boolean;
  logo?: FolderLogoInput;
  material: FolderMaterial;
  onReadyChange?: (ready: boolean) => void;
  optics?: FolderOptics;
  papers: number;
  pattern?: "grid";
  tint?: string;
}

const EMPTY_BULGE = 0.6;
const BULGE_PER_PAPER = 0.9;
const MAX_BULGE = 6;
const BULGE_RATE = 7;
const MOTION_WAKE_MS = 750;
/**
 * A folder lit after the scene is on screen fades its glass in over its CSS
 * look, and the cover drops that look only once the glass covers it.
 */
const LATE_FADE_MS = 300;
const POSE_SETTLE_MS = 120;

const bulgeFor = (papers: number) =>
  papers > 0 ? Math.min(MAX_BULGE, 2 + papers * BULGE_PER_PAPER) : EMPTY_BULGE;

const easeToward = (current: number, target: number, elapsed: number) => {
  const next =
    current + (target - current) * (1 - Math.exp(-elapsed * BULGE_RATE));
  return Math.abs(target - next) <= 0.01 ? target : next;
};

const LitFolder = ({
  boardBase,
  cardPreviews = [],
  glows,
  isExpanded = false,
  isPeeking = false,
  logo,
  material,
  onReadyChange,
  optics,
  papers,
  pattern,
  tint,
}: FolderLightingProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isReady, setReady] = useState(false);
  const hasOptics = Boolean(optics);

  const targetBulgeRef = useRef(bulgeFor(papers));
  const activeUntilRef = useRef(0);
  const onReadyChangeRef = useRef(onReadyChange);
  const opticsRef = useRef(optics);
  const previewsRef = useRef(cardPreviews);
  onReadyChangeRef.current = onReadyChange;
  opticsRef.current = optics;
  previewsRef.current = cardPreviews;

  const logoSrc = logo?.src;
  const logoFinish = logo?.finish;
  const logoRect = logo?.rect;
  const opticsKey = optics
    ? `${optics.tint}:${optics.density}:${optics.maxFrostPx}:${optics.pipeGlow}:${optics.tabY ?? ""}`
    : "";
  const previewKey = cardPreviews
    .map((card) =>
      card.kind === "project" ? `p:${card.imageSrc}` : `a:${card.title}`
    )
    .join("|");

  // biome-ignore lint/correctness/useExhaustiveDependencies: triggers wake window whenever folder/card spring targets change
  useEffect(() => {
    targetBulgeRef.current = bulgeFor(papers);
    activeUntilRef.current = performance.now() + MOTION_WAKE_MS;
    wakeLamp();
  }, [isExpanded, isPeeking, papers]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: opticsKey and previewKey track structural changes cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }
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
    const releaseReadiness = holdFolderReadiness();
    let handOffTimer = 0;

    const readReceiverHeight = () => {
      const caster = element.closest<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`);
      const base = caster
        ? (Number(caster.getAttribute(LAMP_SHADOW_ATTRIBUTE)) || 0) + 3
        : LAMP_LIFT.card + 3;
      return getLiveCasterHeight(caster, base);
    };

    const cleanup = runLitSurface({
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
      label: "Folder lighting",
      motionScale: hasOptics ? 1 : 0.5,
      overhang: FOLDER_CANVAS_MARGIN,
      onFail: () => {
        releaseReadiness();
        setReady(false);
        onReadyChangeRef.current?.(false);
      },
      onReady: () => {
        releaseReadiness();
        setReady(true);
        // While the first view is hidden the swap is unseen; later, the cover
        // keeps its CSS look under the fading glass until the glass is opaque.
        if (isLampSceneHidden()) {
          onReadyChangeRef.current?.(true);
          return;
        }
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
      releaseReadiness();
      window.clearTimeout(handOffTimer);
      setReady(false);
      onReadyChangeRef.current?.(false);
    };
  }, [
    boardBase,
    glows,
    hasOptics,
    logoFinish,
    logoRect,
    logoSrc,
    material,
    opticsKey,
    pattern,
    previewKey,
    tint,
  ]);

  return (
    <canvas
      className="pointer-events-none absolute z-10"
      data-folder-lighting=""
      ref={canvasRef}
      style={{
        height: `calc(100% + ${FOLDER_CANVAS_MARGIN * 2}px)`,
        left: -FOLDER_CANVAS_MARGIN,
        top: -FOLDER_CANVAS_MARGIN,
        width: `calc(100% + ${FOLDER_CANVAS_MARGIN * 2}px)`,
        opacity: isReady ? 1 : 0,
        transition: `opacity ${LATE_FADE_MS}ms ease-out`,
      }}
    />
  );
};

/** Folder material and optical pocket compositor, active while WebGPU lighting is on. */
export const FolderLighting = (props: FolderLightingProps) => {
  const isLampOn = useAtomValue(deskLampAtom);
  return isLampOn ? <LitFolder {...props} /> : null;
};
