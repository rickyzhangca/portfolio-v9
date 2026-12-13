import type { RefObject } from "react";
import { clampSlideIndex, formatGlowRgbCss } from "@/lib/moss-project";
import { tw } from "@/lib/utils";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossFallbackMedia } from "./moss-fallback-media";
import { MossHud } from "./moss-hud";

interface MossWorldViewProps {
  activeIndex: number;
  backButtonRef: RefObject<HTMLButtonElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  dockRef: RefObject<HTMLElement | null>;
  fallbackScreenRef: RefObject<HTMLDivElement | null>;
  hudCardRef: RefObject<HTMLElement | null>;
  hudShown: boolean;
  isDragging: boolean;
  isFallback: boolean;
  isHoveringScreen: boolean;
  onBackHoverChange: (hovered: boolean) => void;
  onBackPressChange: (pressed: boolean) => void;
  onClose: (origin?: { x: number; y: number }) => void;
  onDockLayout: () => void;
  onNextSlide: () => void;
  onPrefetchProject: (index: number) => void;
  onSelectProject: (index: number) => void;
  screenRef: RefObject<HTMLDivElement | null>;
  slideIndices: number[];
  stageRef: RefObject<HTMLDivElement | null>;
  tapPulse: number;
}

export const MossWorldView = ({
  activeIndex,
  backButtonRef,
  dockRef,
  canvasRef,
  fallbackScreenRef,
  hudCardRef,
  hudShown,
  isDragging,
  isFallback,
  isHoveringScreen,
  onBackHoverChange,
  onBackPressChange,
  onClose,
  onDockLayout,
  onNextSlide,
  onPrefetchProject,
  onSelectProject,
  screenRef,
  slideIndices,
  stageRef,
  tapPulse,
}: MossWorldViewProps) => {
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
      className={tw(
        "absolute inset-0 overflow-hidden",
        isFallback ? "bg-[#091322]" : "bg-transparent"
      )}
      data-moss-world=""
      role="dialog"
    >
      {isFallback ? null : (
        <canvas
          className="pointer-events-none absolute inset-0 h-full w-full"
          data-glass-skip=""
          data-moss-canvas=""
          ref={canvasRef}
        />
      )}
      {isFallback ? (
        <div
          className="pointer-events-none absolute inset-0"
          data-moss-fallback=""
          style={{
            background: `radial-gradient(ellipse 68% 58% at 50% 46%, ${formatGlowRgbCss(activeProject.glowColor, 0.24)} 0%, rgb(18 38 68 / 0.88) 45%, rgb(9 19 34) 100%)`,
          }}
        />
      ) : null}
      <div
        className={tw(
          "absolute inset-0 z-10 touch-none select-none",
          stageCursorClass
        )}
        data-moss-stage=""
        ref={stageRef}
      />
      <MossHud
        activeIndex={activeIndex}
        backButtonRef={backButtonRef}
        dockRef={dockRef}
        fallbackMedia={
          isFallback ? (
            <MossFallbackMedia
              screenRef={fallbackScreenRef}
              slide={activeSlide}
              tapPulse={tapPulse}
              title={activeProject.title}
            />
          ) : null
        }
        hudCardRef={hudCardRef}
        isFallback={isFallback}
        onBackHoverChange={onBackHoverChange}
        onBackPressChange={onBackPressChange}
        onClose={onClose}
        onDockLayout={onDockLayout}
        onNextSlide={onNextSlide}
        onPrefetchProject={onPrefetchProject}
        onSelectProject={onSelectProject}
        projects={mossProjects}
        screenRef={screenRef}
        uiVisible={hudShown || isFallback}
      />
    </div>
  );
};
