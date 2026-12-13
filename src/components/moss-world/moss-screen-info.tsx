import NumberFlow, { type Format } from "@number-flow/react";
import { ArrowUpRightIcon } from "@phosphor-icons/react";
import type { MossProject } from "@/lib/moss-project";
import { MOSS_INFO_HEIGHT_PX, MOSS_INFO_STRIP } from "@/lib/moss-screen-layout";
import { restPx } from "./moss-rest-px";

interface MossScreenInfoProps {
  activeIndex: number;
  onNextSlide: () => void;
  projects: readonly MossProject[];
}

const BODY = {
  fontSize: "var(--moss-body)",
  lineHeight: restPx(MOSS_INFO_HEIGHT_PX),
};
/** A year, not a quantity: no thousands separator. */
const YEAR_FORMAT: Format = { useGrouping: false };
/** What the line leaves of the strip, split evenly (`getMossInfoPadding`). */
const PADDING = `calc((${MOSS_INFO_STRIP.toFixed(3)}px - ${restPx(MOSS_INFO_HEIGHT_PX)}) / 2)`;

/**
 * The strip under the screenshot: the year and the linked title as wide as
 * they need on the left, the blurb on one line filling the rest, centred in
 * the strip with the same space on every side.
 */
export const MossScreenInfo = ({
  activeIndex,
  onNextSlide,
  projects,
}: MossScreenInfoProps) => {
  const project = projects[activeIndex] ?? projects[0];
  return (
    <div
      className="absolute inset-x-0 bottom-0 flex items-center"
      style={{
        columnGap: restPx(24),
        height: MOSS_INFO_STRIP,
        paddingInline: PADDING,
      }}
    >
      <div
        className="flex shrink-0 items-baseline whitespace-nowrap"
        style={{ columnGap: restPx(8) }}
      >
        <NumberFlow
          className="font-semibold text-white/50"
          format={YEAR_FORMAT}
          style={BODY}
          value={project.year}
        />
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
