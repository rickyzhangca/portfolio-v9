import { ArrowUpRightIcon } from "@phosphor-icons/react";
import type { MossProject } from "@/lib/moss-project";
import { MOSS_SCREEN_PAD_PX } from "@/lib/moss-screen-layout";
import { restPx } from "./moss-rest-px";

interface MossScreenInfoProps {
  activeIndex: number;
  onNextSlide: () => void;
  projects: readonly MossProject[];
}

const BODY = { fontSize: "var(--moss-body)", lineHeight: restPx(19) };

/**
 * The strip under the screenshot: the year and the linked title as wide as
 * they need on the left, the blurb on one line filling the rest.
 */
export const MossScreenInfo = ({
  activeIndex,
  onNextSlide,
  projects,
}: MossScreenInfoProps) => {
  const project = projects[activeIndex] ?? projects[0];
  return (
    <div
      className="absolute flex items-start"
      style={{
        bottom: restPx(MOSS_SCREEN_PAD_PX),
        columnGap: restPx(24),
        left: restPx(MOSS_SCREEN_PAD_PX),
        right: restPx(MOSS_SCREEN_PAD_PX),
      }}
    >
      <div
        className="flex shrink-0 items-baseline whitespace-nowrap"
        style={{ columnGap: restPx(8) }}
      >
        <span className="font-semibold text-white/50 tabular-nums" style={BODY}>
          {project.year}
        </span>
        <h2 className="font-semibold text-white" style={BODY}>
          <a
            className="pointer-events-auto inline-flex items-center gap-1 rounded-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            href={project.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span>{project.title}</span>
            <ArrowUpRightIcon
              aria-hidden="true"
              className="shrink-0"
              size="0.8em"
              weight="bold"
            />
          </a>
        </h2>
        {project.slides.length > 1 ? (
          <button
            className="pointer-events-auto sr-only focus:not-sr-only focus:w-fit focus:rounded-sm focus:bg-white focus:px-2 focus:py-1 focus:text-[12px] focus:text-neutral-950 focus:outline-2 focus:outline-offset-2"
            onClick={onNextSlide}
            type="button"
          >
            Next project slide
          </button>
        ) : null}
      </div>
      <p
        className="min-w-0 flex-1 truncate text-right text-white/75"
        style={BODY}
      >
        {project.summary}
      </p>
    </div>
  );
};
