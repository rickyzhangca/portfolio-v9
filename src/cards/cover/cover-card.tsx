import { memo, useContext } from "react";
import type { CoverCardContent } from "@/cards/registry";
import { FolderSurfaceReadyContext } from "@/components/lighting/lit-folder";
import { tw } from "@/lib/utils";
import { getCoverLogoRect } from "./cover-layout";

interface CoverCardProps {
  content: CoverCardContent;
}

// A faint printed grid that fades out down the board.
const GRID_STYLE = {
  backgroundImage:
    "linear-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.07) 1px, transparent 1px)",
  backgroundSize: "13px 13px",
  maskImage: "linear-gradient(180deg, black 0%, black 35%, transparent 85%)",
  WebkitMaskImage:
    "linear-gradient(180deg, black 0%, black 35%, transparent 85%)",
};

/**
 * A company folder's front: board, logo and live text as separate layers, so
 * the desk lamp lights the board and the logo's relief (FolderLighting), and
 * the text stays sharp, selectable and in step with the data.
 */
const CoverCardComponent = ({ content }: CoverCardProps) => {
  const logo = getCoverLogoRect(content.board.logoFit);
  const isLitSurfaceActive = useContext(FolderSurfaceReadyContext);
  const suppressCssSurface =
    Boolean(content.board.optics) && isLitSurfaceActive;
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        background: suppressCssSurface
          ? "transparent"
          : content.board.background,
      }}
    >
      {content.board.pattern === "grid" && !suppressCssSurface ? (
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={GRID_STYLE}
        />
      ) : null}
      <img
        alt={content.company}
        className={tw("absolute", suppressCssSurface && "opacity-0")}
        decoding="async"
        height={logo.height}
        src={content.logo}
        style={{ left: logo.x, top: logo.y }}
        width={logo.width}
      />
      {/* Transmissive covers draw their frosted plastic body at z-10; keeping
          their live text at z-20 preserves native Retina DOM sharpness above
          the shader without altering non-WebGPU layout. Offset clear of the
          ultrasonic spine hinge so silkscreened ink sits cleanly on the face. */}
      <div
        className={tw(
          "absolute right-4 bottom-6 left-[32px]",
          content.board.optics && "z-20"
        )}
      >
        {content.index ? (
          <p
            aria-hidden="true"
            className="mb-1 font-mono text-[10px] font-medium tracking-[0.14em] text-[#e2ecee]/55 uppercase drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.24)]"
          >
            {content.index}
          </p>
        ) : null}
        <p className="text-[16px] leading-tight font-semibold tracking-[-0.01em] text-[#eef4f4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]">
          {content.company}
        </p>
        {content.title ? (
          <p
            className="mt-1 text-[12.5px] leading-snug tracking-[0.005em] drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.22)]"
            style={{
              color: content.board.optics
                ? "rgba(226, 236, 238, 0.78)"
                : content.board.accent,
            }}
          >
            {content.title}
          </p>
        ) : null}
      </div>
    </div>
  );
};

export const CoverCard = memo(CoverCardComponent);
