import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { memo, useCallback, useState } from "react";
import type { ProjectCardContent } from "@/cards/registry";
import {
  getProjectPreview,
  getResponsiveImageSources,
} from "@/cards/responsive-image";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { deskLampAtom } from "@/context/atoms";
import { tw } from "@/lib/utils";

/** Crisp physical darkroom photo print corner radius, in CSS px. */
const PRINT_RADIUS = 4;

const DEFAULT_CAPTION_DELAY_S = 0.08;

/**
 * The stylesheet shadow without the lamp, drawn by a pseudo-element under
 * the print's group rather than by each body, so the label's shadow never
 * falls on the print it belongs to.
 */
const PRINT_SHADOW =
  "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:shadow-3xl";

const CAPTION_CLOSE_TRANSITION = {
  opacity: { duration: 0.08, ease: "easeOut" },
  y: { duration: 0.1, ease: "easeIn" },
} as const;

interface ProjectCardProps {
  captionDelay?: number;
  content: ProjectCardContent;
  isExpanded?: boolean;
  isFlying?: boolean;
  priority?: boolean;
}

const ProjectCardComponent = ({
  captionDelay = DEFAULT_CAPTION_DELAY_S,
  content,
  isExpanded = true,
  isFlying = false,
  priority = false,
}: ProjectCardProps) => {
  const [imageError, setImageError] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const handleImageError = useCallback(() => setImageError(true), []);
  const handleImageLoad = useCallback(() => setImageLoaded(true), []);
  const showFullImage = isExpanded || isFlying || priority;
  const { src, srcSet } = showFullImage
    ? getResponsiveImageSources(content.image)
    : { src: getProjectPreview(content.image), srcSet: undefined };
  // Under the lamp every screenshot casts the lamp's shadow, laid out or
  // tucked; the fixed downward shadow would point a different way.
  const isLampOn = useAtomValue(deskLampAtom);

  return (
    <div
      className={tw(
        "flex h-full flex-col gap-1.5",
        isExpanded
          ? "[--print-frame:color-mix(in_oklab,#f4f4f1,#2b2b2a_var(--night-amount))]"
          : "[--print-frame:color-mix(in_oklab,#eaeae6,#2b2b2a_var(--night-amount))]"
      )}
    >
      {/*
       * One print: the label is a tab of the print's own frame, part of the
       * same sheet, so the two cast one shadow and move as one. The shadows
       * sit under both bodies in this isolated group, so neither shades the
       * other where they join.
       */}
      <div
        className={tw(
          "relative isolate flex flex-col items-start",
          !(isExpanded || isLampOn) &&
            "drop-shadow-[0_2px_6px_rgba(0,0,0,0.14)]"
        )}
        // No contact shadow: the lamp draws it as a box-shadow of the
        // border box, which here spans the blank corner beside the label.
        data-lamp-shadow={isExpanded ? LAMP_LIFT.card : LAMP_LIFT.screenshot}
      >
        <LampSprite outline="boxes" />
        <div className="relative w-full rounded-[4px]">
          <div
            className={tw(
              "no-pan rounded-[4px] border-[5px] border-(--print-frame) bg-[color-mix(in_oklab,#f4f4f1,#161616_var(--night-amount))] transition-[border-color] duration-300",
              isExpanded && !isLampOn && PRINT_SHADOW
            )}
          >
            {imageError ? (
              <div className="text-foreground2 flex items-center justify-center p-12">
                No Image
              </div>
            ) : (
              // biome-ignore lint/a11y/noNoninteractiveElementInteractions: error handling
              <img
                alt={content.title}
                className={tw(
                  // FIXME: should support maintaining aspect ratio
                  "aspect-square w-full rounded-xs object-cover transition-[opacity,filter] duration-300",
                  isExpanded
                    ? "brightness-[calc(1_-_0.14*var(--night))] contrast-[calc(1_+_0.03*var(--night))]"
                    : "brightness-[calc(0.92_-_0.14*var(--night))] saturate-[calc(0.96_-_0.08*var(--night))]",
                  imageLoaded ? "opacity-100" : "opacity-0"
                )}
                fetchPriority={showFullImage ? "auto" : "low"}
                height="200"
                loading={priority ? "eager" : "lazy"}
                onError={handleImageError}
                onLoad={handleImageLoad}
                src={src}
                srcSet={srcSet}
                width="200"
              />
            )}
          </div>
          <PaperLighting
            covered={!isExpanded || isFlying}
            kind="photo"
            radius={PRINT_RADIUS}
          />
        </div>
        {/* Rises over the frame's bottom edge, hiding the print's rounded corner there. */}
        <div
          className={tw(
            "no-pan relative -mt-[5px] flex items-center gap-3 rounded-b-[4px] bg-(--print-frame) px-3.5 py-2 text-[13px] text-[color-mix(in_oklab,#1f2633,#e4e4e1_var(--night-ink-amount))]",
            isExpanded && !isLampOn && PRINT_SHADOW,
            // Over the print's lamp lighting canvas (z-10), which reaches past
            // the print's bottom edge and drew its rim across the label.
            isLampOn && "z-20"
          )}
        >
          <span className="font-medium">{content.title}</span>
          {content.link?.url ? (
            <div className="flex items-center gap-1">
              <a
                className="no-drag text-accent flex items-center gap-1"
                href={content.link.url}
                rel="noopener noreferrer"
                target="_blank"
              >
                {content.link.icon ?? (
                  <ArrowUpRightIcon
                    weight={content.link.label ? "regular" : "bold"}
                  />
                )}
                {content.link.label ? (
                  <span className="text-xs">{content.link.label}</span>
                ) : null}
              </a>
            </div>
          ) : null}
          {/* The concave fillet where the tab's right side meets the print. */}
          <span
            aria-hidden="true"
            className="absolute top-[5px] left-full size-1 bg-[radial-gradient(circle_at_100%_100%,transparent_3.5px,var(--print-frame)_4px)]"
          />
        </div>
      </div>
      {content.description ? (
        <motion.div
          animate={{
            opacity: isExpanded ? 1 : 0,
            y: isExpanded ? 0 : -6,
          }}
          className="relative isolate"
          data-lamp-shadow={isExpanded ? LAMP_LIFT.caption : undefined}
          initial={false}
          transition={
            isExpanded
              ? {
                  opacity: {
                    delay: captionDelay + 0.03,
                    duration: 0.2,
                    ease: "easeOut",
                  },
                  y: {
                    damping: 36,
                    delay: captionDelay + 0.03,
                    stiffness: 380,
                    type: "spring",
                  },
                }
              : CAPTION_CLOSE_TRANSITION
          }
        >
          {isExpanded ? <LampSprite outline="box" /> : null}
          <p
            className={tw(
              "no-pan text-foreground1/[calc(100%_-_10%*var(--night))] rounded-[3px] bg-[color-mix(in_oklab,#faf9f6,#151a24_var(--night-amount))] px-3.5 py-2.5 text-[13px] leading-relaxed ring-1 ring-[rgb(255_255_255/calc(0.06*var(--night)))]",
              !isLampOn && "shadow-2xl"
            )}
          >
            {content.description}
          </p>
        </motion.div>
      ) : null}
    </div>
  );
};

export const ProjectCard = memo(ProjectCardComponent);
