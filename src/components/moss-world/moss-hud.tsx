import { XIcon } from "@phosphor-icons/react";
import type {
  MouseEvent,
  ReactNode,
  Ref,
  RefObject,
  SyntheticEvent,
} from "react";
import { useCallback } from "react";
import type { MossProject } from "@/lib/moss-project";
import {
  MOSS_SCREEN_HEIGHT,
  MOSS_SCREEN_WIDTH,
} from "@/lib/moss-screen-layout";
import { tw } from "@/lib/utils";
import { MossDock } from "./moss-dock";
import { MossScreenInfo } from "./moss-screen-info";

export interface MossHudProps {
  activeIndex: number;
  backButtonRef?: Ref<HTMLButtonElement>;
  dockRef?: RefObject<HTMLElement | null>;
  /** The screenshot drawn in the DOM when WebGPU is unavailable. */
  fallbackMedia?: ReactNode;
  hudCardRef?: Ref<HTMLElement>;
  /** True when WebGPU is unavailable; renders CSS backdrop-filter fallback glass. */
  isFallback?: boolean;
  onBackHoverChange?: (hovered: boolean) => void;
  onBackPressChange?: (pressed: boolean) => void;
  onClose: (origin: { x: number; y: number }) => void;
  /** The dock changed size (magnification): its glass is measured again. */
  onDockLayout?: () => void;
  onNextSlide: () => void;
  onPrefetchProject: (projectIndex: number) => void;
  onSelectProject: (projectIndex: number) => void;
  projects: readonly MossProject[];
  /** The layer placed over the iPad screen each frame (`getMossScreenPlacement`). */
  screenRef?: Ref<HTMLDivElement>;
  /** Hidden while the enter/exit transition runs so text never smears. */
  uiVisible?: boolean;
}

export const MossHud = ({
  activeIndex,
  backButtonRef,
  dockRef,
  fallbackMedia,
  hudCardRef,
  isFallback = false,
  onBackHoverChange,
  onBackPressChange,
  onClose,
  onDockLayout,
  onNextSlide,
  onPrefetchProject,
  onSelectProject,
  projects,
  screenRef,
  uiVisible = true,
}: MossHudProps) => {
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
      <div
        className={tw(
          "pointer-events-none absolute top-0 left-0 z-20 origin-top-left select-none",
          isFallback &&
            "rounded-[12px] bg-[#040507] shadow-[0_0_0_22px_#16181d,0_32px_90px_-10px_rgba(0,0,0,0.8)]"
        )}
        data-moss-screen=""
        ref={screenRef}
        style={{ height: MOSS_SCREEN_HEIGHT, width: MOSS_SCREEN_WIDTH }}
      >
        {fallbackMedia}
        <aside
          aria-label="Project details"
          className={tw(
            "absolute inset-0 transition-opacity duration-220 ease-out",
            !uiVisible && "opacity-0"
          )}
          data-moss-hud=""
          inert={!uiVisible}
          ref={hudCardRef}
        >
          <MossScreenInfo
            activeIndex={activeIndex}
            onNextSlide={onNextSlide}
            projects={projects}
          />
        </aside>
      </div>

      {/* Close and the dock sit together, centred as one row on their shared
          centre line; the dock wraps above Close only where the resting row
          (~510px) cannot fit. */}
      <div className="pointer-events-none absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center justify-center gap-3 *:pointer-events-auto max-[600px]:max-w-[calc(100vw-32px)] max-[600px]:flex-wrap-reverse">
        <button
          aria-label="Back to desk"
          className={tw(
            "flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-900 transition-[transform,opacity,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.08] hover:text-black active:scale-[0.93] dark:text-neutral-100 dark:hover:text-white",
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
        <MossDock
          activeIndex={activeIndex}
          dockRef={dockRef}
          isFallback={isFallback}
          onDockClick={handleDockClick}
          onDockIntent={handleDockIntent}
          onLayoutChange={onDockLayout}
          projects={projects}
          visible={uiVisible}
        />
      </div>
    </>
  );
};
