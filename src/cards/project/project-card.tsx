import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useAtomValue } from "jotai";
import { memo, useCallback, useState } from "react";
import type { ProjectCardContent } from "@/cards/registry";
import { getResponsiveImageSources } from "@/cards/responsive-image";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { deskLampAtom } from "@/context/atoms";
import { tw } from "@/lib/utils";

/** Crisp physical darkroom photo print corner radius, in CSS px. */
const PRINT_RADIUS = 4;

const DEFAULT_CAPTION_DELAY_S = 0.08;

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
  const { src, srcSet } = getResponsiveImageSources(content.image);
  // Under the lamp every screenshot casts the lamp's shadow, laid out or
  // tucked; the fixed downward shadow would point a different way.
  const isLampOn = useAtomValue(deskLampAtom);

  return (
    <div className="flex h-full flex-col gap-1.5">
      {/* Isolated so the lamp's shadow canvas sits behind the print. */}
      <div className="relative isolate">
        <div
          className={tw(
            "no-pan overflow-hidden rounded-[4px] border-[5px] border-[#eef3f8] bg-[#eef3f8] transition-shadow dark:border-[#cfd8e3] dark:bg-[#12161f]",
            !isExpanded && "drop-shadow-[0_2px_6px_rgba(0,0,0,0.14)]",
            isExpanded && !isLampOn && "shadow-3xl"
          )}
          data-lamp-contact
          data-lamp-shadow={isExpanded ? LAMP_LIFT.card : LAMP_LIFT.screenshot}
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
                "aspect-square w-full object-cover transition-[opacity,filter] duration-300",
                isExpanded
                  ? "dark:brightness-[0.86] dark:contrast-[1.03]"
                  : "dark:brightness-[0.80] dark:saturate-[0.92]",
                imageLoaded ? "opacity-100" : "opacity-0"
              )}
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
          castsShadow
          covered={!isExpanded || isFlying}
          kind="photo"
          radius={PRINT_RADIUS}
        />
      </div>
      <motion.div
        animate={{
          opacity: isExpanded ? 1 : 0,
          y: isExpanded ? 0 : -6,
        }}
        className="relative isolate w-fit"
        data-lamp-shadow={isExpanded ? LAMP_LIFT.caption : undefined}
        initial={false}
        transition={
          isExpanded
            ? {
                opacity: {
                  delay: captionDelay,
                  duration: 0.2,
                  ease: "easeOut",
                },
                y: {
                  damping: 36,
                  delay: captionDelay,
                  stiffness: 380,
                  type: "spring",
                },
              }
            : CAPTION_CLOSE_TRANSITION
        }
      >
        {isExpanded ? <LampSprite outline="box" /> : null}
        <div
          className={tw(
            "no-pan dark:text-foreground1/90 flex w-fit items-center gap-3 rounded-[3px] bg-[#faf9f6] px-3.5 py-2 text-[13px] dark:bg-[#151a24] dark:ring-1 dark:ring-white/[0.06]",
            !isLampOn && "shadow-2xl"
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
        </div>
      </motion.div>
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
              "no-pan dark:text-foreground1/90 rounded-[3px] bg-[#faf9f6] px-3.5 py-2.5 text-[13px] leading-relaxed dark:bg-[#151a24] dark:ring-1 dark:ring-white/[0.06]",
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
