import type { MouseEvent, RefObject, SyntheticEvent } from "react";
import { useRef } from "react";
import { getMossDockSlot } from "@/lib/moss-dock";
import type { MossProject } from "@/lib/moss-project";
import {
  MOSS_DOCK_GAP,
  MOSS_DOCK_HEIGHT,
  MOSS_DOCK_ICON,
  MOSS_DOCK_PAD,
  MOSS_DOCK_RADIUS,
} from "@/lib/moss-screen-layout";
import { tw } from "@/lib/utils";
import { MossDockLabel } from "./moss-dock-label";
import { useDockMagnify } from "./moss-dock-magnify";

interface MossDockProps {
  activeIndex: number;
  dockRef?: RefObject<HTMLElement | null>;
  /** Without WebGPU the dock's glass is CSS rather than the renderer's lens. */
  isFallback: boolean;
  onDockClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onDockIntent: (event: SyntheticEvent<HTMLButtonElement>) => void;
  /** The dock changed size (magnification). */
  onLayoutChange?: () => void;
  projects: readonly MossProject[];
  visible: boolean;
}

/**
 * The app dock beside the Close button at the foot of the viewport, as tall
 * as it, with a light and a night icon for each project. Its glass is the renderer's lens 0, measured from this box, and it
 * magnifies under a mouse as macOS's dock does (`useDockMagnify`).
 */
export const MossDock = ({
  activeIndex,
  dockRef,
  isFallback,
  onDockClick,
  onDockIntent,
  onLayoutChange,
  projects,
  visible,
}: MossDockProps) => {
  const localRef = useRef<HTMLElement | null>(null);
  const ref = dockRef ?? localRef;
  const { handlers, label, labelRef } = useDockMagnify(
    ref,
    projects.length,
    onLayoutChange
  );
  return (
    <nav
      aria-label="Fun projects dock"
      className={tw(
        "relative flex shrink-0 items-end transition-opacity duration-220 ease-out",
        isFallback && "moss-hud-fallback",
        !visible && "pointer-events-none opacity-0"
      )}
      data-moss-dock=""
      inert={!visible}
      ref={ref}
      {...handlers}
      style={{
        borderRadius: MOSS_DOCK_RADIUS,
        height: MOSS_DOCK_HEIGHT,
        // Each slot carries half a gap either side (`getMossDockSlot`).
        padding: `${MOSS_DOCK_PAD}px ${MOSS_DOCK_PAD - MOSS_DOCK_GAP / 2}px`,
      }}
    >
      <MossDockLabel
        labelRef={labelRef}
        shown={label.shown}
        title={label.index === null ? undefined : projects[label.index]?.title}
      />
      {projects.map((item, index) => (
        <button
          aria-current={index === activeIndex ? "true" : undefined}
          aria-label={item.title}
          className="group relative flex shrink-0 cursor-pointer focus-visible:outline-none"
          data-moss-dock-item={index}
          key={item.id}
          onClick={onDockClick}
          onFocus={onDockIntent}
          onPointerEnter={onDockIntent}
          style={getMossDockSlot(1)}
          type="button"
        >
          <span
            // The icons' own corners are ~26% of a side at any magnification.
            className="block h-full w-full overflow-hidden rounded-[26.3%] shadow-[0_2px_6px_rgba(0,0,0,0.22)] transition-transform duration-150 group-focus-visible:ring-2 group-focus-visible:ring-white group-active:scale-95"
          >
            <img
              alt=""
              className="h-full w-full object-cover"
              height={MOSS_DOCK_ICON}
              src={item.icon}
              width={MOSS_DOCK_ICON}
            />
          </span>
        </button>
      ))}
    </nav>
  );
};
