import type { Ref } from "react";
import { tw } from "@/lib/utils";

interface MossDockLabelProps {
  labelRef: Ref<HTMLDivElement>;
  shown: boolean;
  title: string | undefined;
}

/** One translucent glass fill for the bubble and its pointer, which abut. */
const GLASS =
  "bg-white/35 backdrop-blur-[14px] backdrop-saturate-[1.8] dark:bg-neutral-900/40";

/**
 * macOS's dock label: the hovered or focused icon's name in a glass bubble
 * with a pointer at the icon. `useDockMagnify` places it each frame. Nothing
 * above it may carry a filter or opacity below 1 at rest: either would cut
 * its backdrop blur off from the scene.
 */
export const MossDockLabel = ({
  labelRef,
  shown,
  title,
}: MossDockLabelProps) => (
  <div
    aria-hidden="true"
    className={tw(
      "pointer-events-none absolute top-0 left-0 z-10 flex flex-col items-center transition-opacity duration-100",
      !shown && "opacity-0"
    )}
    data-moss-dock-label=""
    ref={labelRef}
  >
    <div
      className={tw(
        GLASS,
        "rounded-[10px] px-3 py-1 text-[13px] font-medium whitespace-nowrap text-neutral-900 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.7),inset_0_0_0_0.5px_rgba(255,255,255,0.35),0_4px_16px_rgba(0,0,0,0.12)] dark:text-white dark:shadow-[inset_0_0.5px_0_rgba(255,255,255,0.22),inset_0_0_0_0.5px_rgba(255,255,255,0.12),0_4px_16px_rgba(0,0,0,0.35)]"
      )}
    >
      {title}
    </div>
    {/* The pointer: a clipped triangle of the same glass, under the bubble. */}
    <div
      className={tw(GLASS, "-mt-px h-[7px] w-[14px]")}
      style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
    />
  </div>
);
