import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CaretLeftIcon,
  CaretRightIcon,
} from "@phosphor-icons/react";
import type { MouseEvent, Ref } from "react";
import { useCallback } from "react";
import type { MossProject, MossProjectStatus } from "@/lib/moss-project";
import { tw } from "@/lib/utils";

export interface MossHudProps {
  activeIndex: number;
  activeSlideIndex: number;
  backButtonRef?: Ref<HTMLButtonElement>;
  hudCardRef?: Ref<HTMLElement>;
  /** True when WebGPU is unavailable; renders CSS backdrop-filter fallback glass. */
  isFallback?: boolean;
  onClose: (origin: { x: number; y: number }) => void;
  onSelectProject: (projectIndex: number) => void;
  onSelectSlide: (slideIndex: number) => void;
  onStepProject: (delta: number) => void;
  projects: readonly MossProject[];
  /** Hidden while the enter/exit Sweep wave crosses the viewport so text never smears. */
  uiVisible?: boolean;
}

const STATUS_BADGE_CLASSES: Record<MossProjectStatus, string> = {
  Active: "bg-emerald-400/18 text-emerald-100 ring-1 ring-emerald-300/35",
  Archived: "bg-white/12 text-white/80 ring-1 ring-white/20",
  Maintaining: "bg-sky-400/18 text-sky-100 ring-1 ring-sky-300/35",
};

const formatStationNumber = (value: number): string =>
  String(value).padStart(2, "0");

export const MossHud = ({
  activeIndex,
  activeSlideIndex,
  backButtonRef,
  hudCardRef,
  isFallback = false,
  onClose,
  onSelectProject,
  onSelectSlide,
  onStepProject,
  projects,
  uiVisible = true,
}: MossHudProps) => {
  const project = projects[activeIndex] ?? projects[0];
  const stationCount = projects.length;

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

  const handleStepPrev = useCallback(() => {
    onStepProject(-1);
  }, [onStepProject]);

  const handleStepNext = useCallback(() => {
    onStepProject(1);
  }, [onStepProject]);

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
          "absolute top-6 left-6 z-20 flex h-11 w-11 items-center justify-center rounded-full text-white/95 transition-[transform,opacity,color] duration-220 ease-out hover:scale-105 hover:text-white active:scale-95",
          isFallback ? "moss-hud-fallback" : "bg-transparent",
          !uiVisible && "pointer-events-none opacity-0"
        )}
        data-moss-back=""
        onClick={handleBackClick}
        ref={backButtonRef}
        type="button"
      >
        <ArrowLeftIcon size={18} weight="bold" />
      </button>

      <aside
        aria-label="Project details"
        className={tw(
          "absolute right-6 bottom-6 z-20 w-[min(396px,calc(100vw-32px))] rounded-[28px] px-5 pt-4.5 pb-6 text-white transition-opacity duration-220 ease-out select-none",
          isFallback ? "moss-hud-fallback" : "bg-transparent",
          !uiVisible && "pointer-events-none opacity-0"
        )}
        data-moss-hud=""
        ref={hudCardRef}
      >
        {/* Header row: app icon, title + status pill, project stepper */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              alt=""
              className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-white/20"
              height={36}
              src={project.icon}
              width={36}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="truncate text-[17px] font-semibold tracking-tight text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.45)]">
                {project.title}
              </h2>
              <span
                className={tw(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  STATUS_BADGE_CLASSES[project.status]
                )}
              >
                {project.status}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-black/20 p-0.5 ring-1 ring-white/15">
            <button
              aria-label="Previous project"
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white active:scale-95"
              onClick={handleStepPrev}
              type="button"
            >
              <CaretLeftIcon size={14} weight="bold" />
            </button>
            <span
              aria-live="polite"
              className="min-w-[44px] text-center text-[11.5px] font-medium text-white/85 tabular-nums [text-shadow:0_1px_4px_rgba(0,0,0,0.4)]"
              data-moss-station-counter=""
            >
              {formatStationNumber(activeIndex + 1)} /{" "}
              {formatStationNumber(stationCount)}
            </span>
            <button
              aria-label="Next project"
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white active:scale-95"
              onClick={handleStepNext}
              type="button"
            >
              <CaretRightIcon size={14} weight="bold" />
            </button>
          </div>
        </div>

        {/* Summary and optional stats */}
        <div className="mt-3.5 flex flex-col gap-1.5">
          <p className="text-[13.5px] leading-relaxed text-white/90 [text-shadow:0_1px_5px_rgba(0,0,0,0.5)]">
            {project.summary}
          </p>
          {project.stats ? (
            <p className="text-[12px] font-medium text-emerald-200/90 [text-shadow:0_1px_4px_rgba(0,0,0,0.45)]">
              {project.stats}
            </p>
          ) : null}
        </div>

        {/* Slide switcher (when project has multiple slides) */}
        {project.slides.length > 1 ? (
          <div
            aria-label="Project slides"
            className="mt-3 flex flex-wrap items-center gap-1.5"
            role="tablist"
          >
            {project.slides.map((slide, index) => {
              const isActive = index === activeSlideIndex;
              return (
                <button
                  aria-selected={isActive}
                  className={tw(
                    "rounded-full px-3 py-1 text-[12px] font-medium transition-colors",
                    isActive
                      ? "bg-white/22 text-white shadow-xs ring-1 ring-white/30"
                      : "bg-black/20 text-white/75 ring-1 ring-white/14 hover:bg-white/14 hover:text-white"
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

        {/* Action footer */}
        <div className="mt-3.5 flex items-center gap-2">
          <a
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/92 px-4 py-2.5 text-[13.5px] font-semibold text-neutral-950 shadow-sm ring-1 ring-white/50 transition-[transform,background-color] duration-150 hover:bg-white active:scale-[0.98]"
            href={project.primaryLink.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span>{project.primaryLink.label}</span>
            {project.primaryLink.count ? (
              <span className="rounded-full bg-neutral-950/10 px-1.5 py-0.5 text-[11.5px] font-medium text-neutral-700 tabular-nums">
                {project.primaryLink.count}
              </span>
            ) : null}
            <ArrowUpRightIcon size={15} weight="bold" />
          </a>

          {project.secondaryLink ? (
            <a
              className="flex shrink-0 items-center justify-center gap-1 rounded-full bg-black/25 px-3.5 py-2.5 text-[13px] font-medium text-white/95 ring-1 ring-white/20 transition-[transform,background-color] duration-150 hover:bg-white/18 active:scale-[0.98]"
              href={project.secondaryLink.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>{project.secondaryLink.label}</span>
              <ArrowUpRightIcon size={14} weight="bold" />
            </a>
          ) : null}
        </div>

        {/* 9-project mini app icon dock */}
        <nav
          aria-label="Fun projects dock"
          className="mt-3 border-t border-white/12 pt-2.5"
        >
          <div className="grid grid-cols-9 gap-1.5">
            {projects.map((item, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  aria-current={isActive ? "true" : undefined}
                  aria-label={item.title}
                  className={tw(
                    "group relative flex flex-col items-center focus-visible:outline-none",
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
                      "block aspect-square w-full max-w-[32px] overflow-hidden rounded-[9px] transition-transform duration-150 group-focus-visible:ring-2 group-focus-visible:ring-emerald-300",
                      isActive
                        ? "-translate-y-0.5 scale-105 shadow-[0_4px_12px_rgba(0,0,0,0.45)] ring-[1.5px] ring-white/85"
                        : "ring-1 ring-white/18 group-hover:scale-105 group-active:scale-95"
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
                        ? "scale-100 bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.95)]"
                        : "scale-0 bg-white/0"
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
