import { useAtomValue } from "jotai";
import { createContext, useEffect, useRef, useState } from "react";
import { deskLampAtom } from "@/context/atoms";
import { FOLDER_CANVAS_MARGIN } from "@/lib/folder-shape";
import { wakeLamp } from "./desk-lamp";
import { type FolderReadiness, startLitFolder } from "./lit-folder-run";
import {
  bulgeFor,
  type FolderLightingProps,
  LATE_FADE_MS,
  MOTION_WAKE_MS,
} from "./lit-folder-support";

/**
 * True when a transmissive folder's WebGPU cover has drawn its first frame and
 * owns the frosted surface + logo, so `CoverCard` / `FolderCoverCard` hide
 * their CSS board while keeping foreground DOM text and labels sharp at `z-20`.
 */
export const FolderSurfaceReadyContext = createContext(false);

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
  const [readiness, setReady] = useState<FolderReadiness>("pending");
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
    const cleanup = startLitFolder({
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
    });
    return cleanup;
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
        opacity: readiness === "pending" ? 0 : 1,
        transition:
          readiness === "fading"
            ? `opacity ${LATE_FADE_MS}ms ease-out`
            : "none",
      }}
    />
  );
};

/** Folder material and optical pocket compositor, active while WebGPU lighting is on. */
export const FolderLighting = (props: FolderLightingProps) => {
  const isLampOn = useAtomValue(deskLampAtom);
  return isLampOn ? <LitFolder {...props} /> : null;
};
