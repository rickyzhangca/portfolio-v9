import { memo } from "react";
import type { StickyNoteCardContent } from "@/cards/registry";
import { PaperLighting } from "@/components/lighting/lit-paper";
import { tw } from "@/lib/utils";

interface StickyNoteCardProps {
  content: StickyNoteCardContent;
}

const StickyNoteCardComponent = ({ content }: StickyNoteCardProps) => {
  const colorMap: Record<
    NonNullable<StickyNoteCardContent["color"]>,
    string
  > = {
    pink: "bg-[color-mix(in_oklab,var(--color-pink-200),#2e1a24_var(--night-amount))] text-[color-mix(in_oklab,var(--foreground1),color-mix(in_oklab,var(--color-pink-100)_90%,transparent)_var(--night-ink-amount))]",
    blue: "bg-[color-mix(in_oklab,var(--color-blue-200),#192433_var(--night-amount))] text-[color-mix(in_oklab,var(--foreground1),color-mix(in_oklab,var(--color-sky-100)_90%,transparent)_var(--night-ink-amount))]",
    green:
      "bg-[color-mix(in_oklab,var(--color-green-200),#182a21_var(--night-amount))] text-[color-mix(in_oklab,var(--foreground1),color-mix(in_oklab,var(--color-emerald-100)_90%,transparent)_var(--night-ink-amount))]",
    orange:
      "bg-[color-mix(in_oklab,var(--color-orange-200),#2f1f14_var(--night-amount))] text-[color-mix(in_oklab,var(--foreground1),color-mix(in_oklab,var(--color-orange-100)_90%,transparent)_var(--night-ink-amount))]",
    yellow:
      "bg-[color-mix(in_oklab,var(--color-yellow-200),#2a2416_var(--night-amount))] text-[color-mix(in_oklab,var(--foreground1),color-mix(in_oklab,var(--color-amber-100)_90%,transparent)_var(--night-ink-amount))]",
  };
  const colorClass = colorMap[content.color ?? "yellow"];

  return (
    <div
      className={tw(
        "relative isolate h-full w-full rounded-[2px] p-4 shadow-md",
        colorClass
      )}
    >
      {/*
       * Top adhesive strip: a faint sheen that fades out. It once ended in a
       * dark stop for the strip's edge, which read as a line drawn across
       * the note above its first line of text.
       */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[18px] rounded-t-[2px] bg-[linear-gradient(180deg,rgb(255_255_255/calc(0.08_-_0.025*var(--night))),transparent)]"
      />
      <p className="font-hand text-sm wrap-break-word whitespace-pre-wrap">
        {content.content}
      </p>
      <PaperLighting kind="sticky" radius={2} />
    </div>
  );
};

export const StickyNoteCard = memo(StickyNoteCardComponent);
