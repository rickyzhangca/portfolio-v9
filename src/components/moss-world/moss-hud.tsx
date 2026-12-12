import { ArrowUpRightIcon, XIcon } from "@phosphor-icons/react";
import type { MouseEvent, Ref, SyntheticEvent } from "react";
import { useCallback } from "react";
import type { MossProject } from "@/lib/moss-project";
import { tw } from "@/lib/utils";

export interface MossHudProps {
  activeIndex: number;
  backButtonRef?: Ref<HTMLButtonElement>;
  hudCardRef?: Ref<HTMLElement>;
  /** True when WebGPU is unavailable; renders CSS backdrop-filter fallback glass. */
  isFallback?: boolean;
  onBackHoverChange?: (hovered: boolean) => void;
  onBackPressChange?: (pressed: boolean) => void;
  onClose: (origin: { x: number; y: number }) => void;
  onNextSlide: () => void;
  onPrefetchProject: (projectIndex: number) => void;
  onSelectProject: (projectIndex: number) => void;
  projects: readonly MossProject[];
  /** Hidden while the enter/exit transition runs so text never smears. */
  uiVisible?: boolean;
}

export const MossHud = ({
  activeIndex,
  backButtonRef,
  hudCardRef,
  isFallback = false,
  onBackHoverChange,
  onBackPressChange,
  onClose,
  onNextSlide,
  onPrefetchProject,
  onSelectProject,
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

  const handleDockClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      onSelectProject(Number(event.currentTarget.dataset.mossDockItem));
    },
    [onSelectProject]
  );
  const handleDockIntent = useCallback(
    (event: SyntheticEvent<HTMLButtonElement>) => {
      onPrefetchProject(Number(event.currentTarget.dataset.mossDockItem));
    },
    [onPrefetchProject]
  );

  return (
    <>
      <button
        aria-label="Back to desk"
        className={tw(
          "absolute bottom-6 left-1/2 z-20 flex h-14 w-14 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full text-neutral-900 transition-[transform,opacity,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.08] hover:text-black active:scale-[0.93] dark:text-neutral-100 dark:hover:text-white",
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
        inert={!uiVisible}
        ref={hudCardRef}
      >
        {/* Title, summary & optional stats floating directly over the open sky */}
        <div className="flex flex-col gap-2">
          <h2 className="text-[24px] leading-tight font-semibold tracking-tight text-neutral-950 [text-shadow:0_1px_14px_rgba(255,255,255,0.55)] dark:text-neutral-100 dark:[text-shadow:0_1px_14px_rgba(0,0,0,0.8)]">
            <a
              className="inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              href={project.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              <span>{project.title}</span>
              <ArrowUpRightIcon
                aria-hidden="true"
                className="shrink-0"
                size={15}
                weight="bold"
              />
            </a>
          </h2>
          <p className="text-[14.5px] leading-relaxed text-neutral-900/90 [text-shadow:0_1px_12px_rgba(255,255,255,0.5)] dark:text-slate-200 dark:[text-shadow:0_1px_12px_rgba(0,0,0,0.8)]">
            {project.summary}
          </p>
          {project.stats ? (
            <p className="text-[12.5px] font-medium text-sky-950/85 [text-shadow:0_1px_10px_rgba(255,255,255,0.55)] dark:text-slate-300 dark:[text-shadow:0_1px_10px_rgba(0,0,0,0.8)]">
              {project.stats}
            </p>
          ) : null}
        </div>

        {project.slides.length > 1 ? (
          <button
            className="sr-only focus:not-sr-only focus:mt-3 focus:rounded-sm focus:bg-white focus:px-2 focus:py-1 focus:text-neutral-950 focus:outline-2 focus:outline-offset-2 dark:focus:bg-neutral-900 dark:focus:text-white"
            onClick={onNextSlide}
            type="button"
          >
            Next project slide
          </button>
        ) : null}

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
                  key={item.id}
                  onClick={handleDockClick}
                  onFocus={handleDockIntent}
                  onPointerEnter={handleDockIntent}
                  title={item.title}
                  type="button"
                >
                  <span
                    className={tw(
                      "block aspect-square w-full max-w-[32px] overflow-hidden rounded-[9px] transition-transform duration-150 group-focus-visible:ring-2 group-focus-visible:ring-neutral-950 dark:group-focus-visible:ring-white dark:group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-offset-slate-950",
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
                        ? "scale-100 bg-neutral-950 dark:bg-white"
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
