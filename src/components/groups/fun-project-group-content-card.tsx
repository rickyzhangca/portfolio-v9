"use no memo";

import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { Suspense } from "react";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { SPRING_PRESETS, TRANSITIONS } from "@/lib/animation";
import { tw } from "@/lib/utils";
import type { CanvasFunStackItem } from "@/types/canvas";
import { ProjectDescription } from "./fun-project-group-markdown";

const STAGGER_DELAY = 0.1;

interface FunContentCardProps {
  contentWidth: number;
  funItem: CanvasFunStackItem["card"]["content"]["items"][number];
  getRefCallback: (index: number) => (el: HTMLDivElement | null) => void;
  index: number;
  isLampOn: boolean;
  itemCount: number;
  offsetX: number;
  offsetY: number;
  onDescriptionReady: (index: number) => void;
  shouldAnimateContent: boolean;
}

export const FunContentCard = ({
  contentWidth,
  funItem,
  getRefCallback,
  index,
  isLampOn,
  itemCount,
  offsetX,
  offsetY,
  onDescriptionReady,
  shouldAnimateContent,
}: FunContentCardProps) => {
  return (
    <motion.div
      animate={{
        opacity: shouldAnimateContent ? 1 : 0,
        scale: shouldAnimateContent ? 1 : 0.8,
        x: offsetX,
        y: offsetY,
      }}
      className="absolute top-0 left-0 origin-top-left will-change-transform"
      data-fun-content-card-index={index}
      // Under the lamp the details lie on the desk like cards.
      data-lamp-shadow={isLampOn ? LAMP_LIFT.card : undefined}
      initial={false}
      style={{
        zIndex: itemCount - index - 1,
        pointerEvents: shouldAnimateContent ? "auto" : "none",
        visibility: shouldAnimateContent ? "visible" : "hidden",
      }}
      transition={
        shouldAnimateContent
          ? {
              ...SPRING_PRESETS.snappy,
              delay: index * STAGGER_DELAY,
              opacity: {
                ...SPRING_PRESETS.snappy,
                delay: index * STAGGER_DELAY * 1.2,
              },
            }
          : TRANSITIONS.none
      }
    >
      <LampSprite outline="box" />
      <div
        className="bg-background2 outline-border flex flex-col gap-5 rounded-3xl p-6 outline"
        ref={getRefCallback(index)}
        style={{ width: contentWidth }}
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <img
              alt={funItem.title}
              height={36}
              src={funItem.icon}
              width={40}
            />
            <span className="text-xl font-semibold">{funItem.title}</span>
          </div>
          <span
            className={tw(
              "inline-block rounded-full px-2.5 py-1 text-xs font-medium outline",
              funItem.status === "Active" &&
                "bg-green-500/10 text-[color-mix(in_oklab,var(--color-green-700),var(--color-emerald-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-green-700)_30%,transparent),color-mix(in_oklab,var(--color-emerald-400)_30%,transparent)_var(--night-amount))]",
              funItem.status === "Maintaining" &&
                "bg-blue-500/10 text-[color-mix(in_oklab,var(--color-blue-700),var(--color-sky-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-blue-700)_30%,transparent),color-mix(in_oklab,var(--color-sky-400)_30%,transparent)_var(--night-amount))]",
              funItem.status === "Archived" &&
                "bg-gray-500/10 text-[color-mix(in_oklab,var(--color-gray-700),var(--color-slate-300)_var(--night-ink-amount))] outline-[color-mix(in_oklab,color-mix(in_oklab,var(--color-gray-700)_30%,transparent),color-mix(in_oklab,var(--color-slate-400)_30%,transparent)_var(--night-amount))]"
            )}
          >
            {funItem.status}
          </span>
        </div>

        {funItem.image ? (
          <img
            alt={funItem.title}
            className="outline-border w-full rounded-md outline"
            height={200}
            src={funItem.image}
            width={380}
          />
        ) : null}

        <div className="prose prose-sm text-foreground1/80 max-w-none">
          <Suspense fallback={null}>
            <ProjectDescription
              content={funItem.description}
              index={index}
              onReady={onDescriptionReady}
            />
          </Suspense>
        </div>

        {funItem.link ? (
          <a
            className="from-background3 to-background4 text-foreground1 outline-border hover:from-background4 relative flex w-full items-center justify-center gap-3 rounded-full bg-linear-to-b px-6 py-3 text-center shadow outline transition hover:shadow-md"
            href={funItem.link.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            View
            {funItem.link.type
              ? ` on ${funItem.link.type === "Figma" ? "Figma" : "GitHub"}`
              : ""}
            {funItem.link.count ? (
              <span className="text-foreground2 flex items-center gap-0.5">
                <ArrowUpRightIcon />
                {funItem.link.count}
              </span>
            ) : null}
          </a>
        ) : null}
      </div>
    </motion.div>
  );
};
