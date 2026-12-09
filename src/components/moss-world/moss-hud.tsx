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
  onClose: (origin: { x: number; y: number }) => void;
  onSelectSlide: (slideIndex: number) => void;
  onStepStation: (delta: number) => void;
  project: MossProject;
  stationCount: number;
}

const STATUS_BADGE_CLASSES: Record<MossProjectStatus, string> = {
  Active: "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/30",
  Archived: "bg-white/10 text-white/70 ring-1 ring-white/15",
  Maintaining: "bg-sky-400/15 text-sky-200 ring-1 ring-sky-300/30",
};

const formatStationNumber = (value: number): string =>
  String(value).padStart(2, "0");

export const MossHud = ({
  activeIndex,
  activeSlideIndex,
  backButtonRef,
  onClose,
  onSelectSlide,
  onStepStation,
  project,
  stationCount,
}: MossHudProps) => {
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
    onStepStation(-1);
  }, [onStepStation]);

  const handleStepNext = useCallback(() => {
    onStepStation(1);
  }, [onStepStation]);

  const handleSlideTabClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const index = Number(event.currentTarget.dataset.slideIndex);
      if (!Number.isNaN(index)) {
        onSelectSlide(index);
      }
    },
    [onSelectSlide]
  );

  return (
    <>
      <button
        aria-label="Back to desk"
        className="moss-hud-card absolute top-6 left-6 z-20 flex h-11 w-11 items-center justify-center !rounded-full text-white/90 transition-[transform,color] duration-200 hover:scale-105 hover:text-white active:scale-95"
        onClick={handleBackClick}
        ref={backButtonRef}
        type="button"
      >
        <ArrowLeftIcon size={18} weight="bold" />
      </button>

      <aside
        aria-label="Project details"
        className="moss-hud-card absolute right-6 bottom-6 z-20 w-[min(388px,calc(100vw-32px))] p-5 text-white select-none"
        data-moss-hud=""
      >
        {/* Header row: app icon, title + status pill, station stepper */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              alt=""
              className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
              height={36}
              src={project.icon}
              width={36}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="truncate text-[17px] font-semibold tracking-tight text-white">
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

          <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5 ring-1 ring-white/10">
            <button
              aria-label="Previous project"
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/12 hover:text-white active:scale-95"
              onClick={handleStepPrev}
              type="button"
            >
              <CaretLeftIcon size={14} weight="bold" />
            </button>
            <span
              aria-live="polite"
              className="min-w-[44px] text-center text-[11.5px] font-medium text-white/75 tabular-nums"
              data-moss-station-counter=""
            >
              {formatStationNumber(activeIndex + 1)} /{" "}
              {formatStationNumber(stationCount)}
            </span>
            <button
              aria-label="Next project"
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/12 hover:text-white active:scale-95"
              onClick={handleStepNext}
              type="button"
            >
              <CaretRightIcon size={14} weight="bold" />
            </button>
          </div>
        </div>

        {/* Summary and optional stats */}
        <div className="mt-3.5 flex flex-col gap-2">
          <p className="text-[13.5px] leading-relaxed text-white/82">
            {project.summary}
          </p>
          {project.stats ? (
            <p className="text-[12px] font-medium text-emerald-200/75">
              {project.stats}
            </p>
          ) : null}
        </div>

        {/* Slide switcher (when project has multiple slides) */}
        {project.slides.length > 1 ? (
          <div
            aria-label="Project slides"
            className="mt-3.5 flex flex-wrap items-center gap-1.5"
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
                      ? "bg-white/18 text-white shadow-xs ring-1 ring-white/25"
                      : "bg-white/[0.05] text-white/65 ring-1 ring-white/10 hover:bg-white/10 hover:text-white/90"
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
        <div className="mt-4 flex items-center gap-2">
          <a
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/92 px-4 py-2.5 text-[13.5px] font-semibold text-neutral-950 shadow-sm transition-[transform,background-color] duration-150 hover:bg-white active:scale-[0.98]"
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
              className="flex shrink-0 items-center justify-center gap-1 rounded-full bg-white/10 px-3.5 py-2.5 text-[13px] font-medium text-white/90 ring-1 ring-white/15 transition-[transform,background-color] duration-150 hover:bg-white/16 active:scale-[0.98]"
              href={project.secondaryLink.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>{project.secondaryLink.label}</span>
              <ArrowUpRightIcon size={14} weight="bold" />
            </a>
          ) : null}
        </div>
      </aside>
    </>
  );
};
