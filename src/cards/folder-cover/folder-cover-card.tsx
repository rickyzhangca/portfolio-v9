import { useContext } from "react";
import type { FolderCoverCardContent } from "@/cards/registry";
import { getResponsiveImageSources } from "@/cards/responsive-image";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { useCanvasEnvironment } from "@/context/canvas-layout";
import { tw } from "@/lib/utils";

/** The label's corner radius, in CSS px. */
const LABEL_RADIUS = 3;

export function FolderCoverCard({
  content,
}: {
  content: FolderCoverCardContent;
}) {
  const { layout } = useCanvasEnvironment();
  const isLitSurfaceActive = useContext(FolderSurfaceReadyContext);
  const suppressCssSurface = Boolean(content.optics) && isLitSurfaceActive;
  return (
    <div className="relative h-full p-4">
      <div
        aria-hidden="true"
        className="absolute inset-0"
        data-folder-css-surface=""
        data-snapshot-bg="#cc8638"
        style={{
          background: suppressCssSurface ? "transparent" : "#cc8638",
          filter:
            content.optics && !suppressCssSurface
              ? "brightness(calc(1 - 0.4 * var(--night, 0))) saturate(calc(1 - 0.5 * var(--night, 0)))"
              : undefined,
        }}
      >
        {content.image ? (
          <img
            alt=""
            className={tw(
              "absolute inset-0 h-full w-full object-cover",
              suppressCssSurface && "opacity-0"
            )}
            data-snapshot-hidden={suppressCssSurface ? "" : undefined}
            height={1020}
            width={720}
            {...getResponsiveImageSources(content.image, !layout.compact)}
          />
        ) : null}
      </div>
      {/* A physical cream masking-tape / archival cotton label stuck askew on
          the folder, cleared past the 28px spine. Stays real cream paper under
          dim studio light rather than inverting to dark-mode teal. */}
      <div
        className="relative isolate z-20 mt-2.5 ml-4 inline-block -rotate-2 bg-[color-mix(in_oklab,#fbf7ee,#ece4d4_var(--night-amount))] px-3 py-1.5 text-[color-mix(in_oklab,#26221b,#221d16_var(--night-amount))] brightness-[calc(1_-_0.18*var(--night))] drop-shadow-[0_1px_2px_rgba(0,0,0,0.18)]"
        data-lamp-custom-shadow=""
        data-lamp-shadow={LAMP_LIFT.label}
        style={{ borderRadius: LABEL_RADIUS }}
      >
        <p className="font-hand text-sm wrap-break-word whitespace-pre-wrap">
          {content.label}
        </p>
        <PaperLighting kind="label" radius={LABEL_RADIUS} />
      </div>
    </div>
  );
}
