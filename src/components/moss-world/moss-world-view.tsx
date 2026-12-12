import type { RefObject } from "react";
import { clampSlideIndex, formatGlowRgbCss } from "@/lib/moss-project";
import { tw } from "@/lib/utils";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossHud } from "./moss-hud";

interface MossWorldViewProps {
  activeIndex: number;
  backButtonRef: RefObject<HTMLButtonElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  fallbackScreenRef: RefObject<HTMLDivElement | null>;
  hudCardRef: RefObject<HTMLElement | null>;
  hudShown: boolean;
  isDragging: boolean;
  isFallback: boolean;
  isHoveringScreen: boolean;
  onBackHoverChange: (hovered: boolean) => void;
  onBackPressChange: (pressed: boolean) => void;
  onClose: (origin?: { x: number; y: number }) => void;
  onNextSlide: () => void;
  onPrefetchProject: (index: number) => void;
  onSelectProject: (index: number) => void;
  slideIndices: number[];
  stageRef: RefObject<HTMLDivElement | null>;
  tapPulse: number;
}

export const MossWorldView = ({
  activeIndex,
  backButtonRef,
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
  onNextSlide,
  onPrefetchProject,
  onSelectProject,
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
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 pb-36 md:pb-16"
          data-moss-fallback=""
          style={{
            background: `radial-gradient(ellipse 68% 58% at 50% 42%, ${formatGlowRgbCss(activeProject.glowColor, 0.24)} 0%, rgb(18 38 68 / 0.88) 45%, rgb(9 19 34) 100%)`,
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
        hudCardRef={hudCardRef}
        isFallback={isFallback}
        onBackHoverChange={onBackHoverChange}
        onBackPressChange={onBackPressChange}
        onClose={onClose}
        onNextSlide={onNextSlide}
        onPrefetchProject={onPrefetchProject}
        onSelectProject={onSelectProject}
        projects={mossProjects}
        uiVisible={hudShown || isFallback}
      />
    </div>
  );
};
