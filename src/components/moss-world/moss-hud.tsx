import { ArrowUpRightIcon, XIcon } from "@phosphor-icons/react";
import type { MouseEvent, Ref } from "react";
import { useCallback } from "react";
import type { MossProject } from "@/lib/moss-project";
import { tw } from "@/lib/utils";

export interface MossHudProps {
  activeIndex: number;
  activeSlideIndex: number;
  backButtonRef?: Ref<HTMLButtonElement>;
  hudCardRef?: Ref<HTMLElement>;
  /** True when WebGPU is unavailable; renders CSS backdrop-filter fallback glass. */
  isFallback?: boolean;
  onBackHoverChange?: (hovered: boolean) => void;
  onBackPressChange?: (pressed: boolean) => void;
  onClose: (origin: { x: number; y: number }) => void;
  onSelectProject: (projectIndex: number) => void;
  onSelectSlide: (slideIndex: number) => void;
  projects: readonly MossProject[];
  /** Hidden while the enter/exit transition runs so text never smears. */
  uiVisible?: boolean;
}

export const MossHud = ({
  activeIndex,
  activeSlideIndex,
  backButtonRef,
  hudCardRef,
  isFallback = false,
  onBackHoverChange,
  onBackPressChange,
  onClose,
  onSelectProject,
  onSelectSlide,
  projects,
  uiVisible = true,
}: MossHudProps) => {
  const project = projects[activeIndex] ?? projects[0];

  const handleBackHoverOn = useCallback(() => {
    onBackHoverChange?.(true);
  }, [onBackHoverChange]);

  const handleBackLeave = useCallback(() => {
    onBackHoverChange?.(false);
    onBackPressChange?.(false);
  }, [onBackHoverChange, onBackPressChange]);

  const handleBackPressDown = useCallback(() => {
    onBackPressChange?.(true);
  }, [onBackPressChange]);

  const handleBackPressUp = useCallback(() => {
    onBackPressChange?.(false);
  }, [onBackPressChange]);

  const handleBackClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      onClose({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
    },
    [onClose]
  );

  const handleSlideTabClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const index = Number(event.currentTarget.dataset.slideIndex);
      if (!Number.isNaN(index)) {
        onSelectSlide(index);
      }
    },
    [onSelectSlide]
  );

  const handleDockClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const index = Number(event.currentTarget.dataset.projectIndex);
      if (!Number.isNaN(index)) {
        onSelectProject(index);
      }
    },
    [onSelectProject]
  );

  return (
    <>
      <button
        aria-label="Back to desk"
        className={tw(
          "absolute bottom-6 left-1/2 z-20 flex h-14 w-14 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full text-neutral-900 transition-[transform,opacity,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.08] hover:text-black active:scale-[0.93]",
          isFallback ? "moss-hud-fallback" : "bg-transparent",
          !uiVisible && "pointer-events-none opacity-0"
        )}
        data-moss-back=""
        onBlur={handleBackLeave}
        onClick={handleBackClick}
        onFocus={handleBackHoverOn}
        onPointerCancel={handleBackPressUp}
        onPointerDown={handleBackPressDown}
        onPointerEnter={handleBackHoverOn}
        onPointerLeave={handleBackLeave}
        onPointerUp={handleBackPressUp}
        ref={backButtonRef}
        type="button"
      >
        <XIcon size={20} weight="bold" />
      </button>

      <aside
        aria-label="Project details"
        className={tw(
          "absolute bottom-24 left-1/2 z-20 w-[min(360px,calc(100vw-40px))] -translate-x-1/2 bg-transparent text-neutral-950 transition-opacity duration-220 ease-out select-none min-[900px]:top-[48%] min-[900px]:bottom-auto min-[900px]:left-[65%] min-[900px]:w-[min(340px,31vw)] min-[900px]:translate-x-0 min-[900px]:-translate-y-1/2",
          !uiVisible && "pointer-events-none opacity-0"
        )}
        data-moss-hud=""
        ref={hudCardRef}
      >
        {/* Title, summary & optional stats floating directly over the open sky */}
        <div className="flex flex-col gap-2">
          <h2 className="text-[24px] leading-tight font-semibold tracking-tight text-neutral-950 [text-shadow:0_1px_14px_rgba(255,255,255,0.55)]">
            {project.title}
          </h2>
          <p className="text-[14.5px] leading-relaxed text-neutral-900/90 [text-shadow:0_1px_12px_rgba(255,255,255,0.5)]">
            {project.summary}
          </p>
          {project.stats ? (
            <p className="text-[12.5px] font-medium text-sky-950/85 [text-shadow:0_1px_10px_rgba(255,255,255,0.55)]">
              {project.stats}
            </p>
          ) : null}
        </div>

        {/* Slide switcher (when project has multiple slides) */}
        {project.slides.length > 1 ? (
          <div
            aria-label="Project slides"
            className="mt-4 flex flex-wrap items-center gap-1.5"
            role="tablist"
          >
            {project.slides.map((slide, index) => {
              const isActive = index === activeSlideIndex;
              return (
                <button
                  aria-selected={isActive}
                  className={tw(
                    "cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors",
                    isActive
                      ? "bg-neutral-950 text-white shadow-xs"
                      : "bg-white/42 text-neutral-800 ring-1 ring-white/50 backdrop-blur-md hover:bg-white/65 hover:text-neutral-950"
                  )}
                  data-slide-index={index}
                  key={slide.label}
                  onClick={handleSlideTabClick}
                  role="tab"
                  type="button"
                >
                  {slide.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Action links */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <a
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-neutral-950 px-5 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_8px_22px_-6px_rgba(8,20,40,0.45)] transition-[transform,background-color] duration-150 hover:bg-neutral-800 active:scale-[0.98]"
            href={project.primaryLink.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span>{project.primaryLink.label}</span>
            {project.primaryLink.count ? (
              <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[11.5px] font-medium text-white/90 tabular-nums">
                {project.primaryLink.count}
              </span>
            ) : null}
            <ArrowUpRightIcon size={15} weight="bold" />
          </a>

          {project.secondaryLink ? (
            <a
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-full bg-white/45 px-4 py-2.5 text-[13px] font-medium text-neutral-950 ring-1 ring-white/55 backdrop-blur-md transition-[transform,background-color] duration-150 hover:bg-white/70 active:scale-[0.98]"
              href={project.secondaryLink.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>{project.secondaryLink.label}</span>
              <ArrowUpRightIcon size={14} weight="bold" />
            </a>
          ) : null}
        </div>

        {/* 9-project mini app icon dock floating lightly below */}
        <nav aria-label="Fun projects dock" className="mt-6">
          <div className="grid max-w-[332px] grid-cols-9 gap-1.5">
            {projects.map((item, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  aria-current={isActive ? "true" : undefined}
                  aria-label={item.title}
                  className={tw(
                    "group relative flex cursor-pointer flex-col items-center focus-visible:outline-none",
                    isActive
                      ? "opacity-100"
                      : "opacity-80 transition-opacity duration-150 hover:opacity-100"
                  )}
                  data-moss-dock-item={index}
                  data-project-index={index}
                  key={item.id}
                  onClick={handleDockClick}
                  title={item.title}
                  type="button"
                >
                  <span
                    className={tw(
                      "block aspect-square w-full max-w-[32px] overflow-hidden rounded-[9px] transition-transform duration-150 group-focus-visible:ring-2 group-focus-visible:ring-neutral-950",
                      isActive
                        ? "-translate-y-0.5 scale-108 shadow-[0_6px_16px_rgba(10,25,50,0.34)] ring-[1.5px] ring-white"
                        : "shadow-[0_3px_10px_rgba(10,25,50,0.18)] ring-1 ring-white/45 group-hover:scale-105 group-active:scale-95"
                    )}
                  >
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      height={32}
                      src={item.icon}
                      width={32}
                    />
                  </span>
                  <span
                    aria-hidden="true"
                    className={tw(
                      "mt-1 h-1 w-1 rounded-full transition-all duration-150",
                      isActive
                        ? "scale-100 bg-neutral-950"
                        : "scale-0 bg-neutral-950/0"
                    )}
                  />
                </button>
              );
            })}
          </div>
        </nav>
      </aside>
    </>
  );
};
