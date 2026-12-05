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
    pink: "bg-pink-200 dark:bg-[#2e1a24] dark:text-pink-100/90",
    blue: "bg-blue-200 dark:bg-[#192433] dark:text-sky-100/90",
    green: "bg-green-200 dark:bg-[#182a21] dark:text-emerald-100/90",
    orange: "bg-orange-200 dark:bg-[#2f1f14] dark:text-orange-100/90",
    yellow: "bg-yellow-200 dark:bg-[#2a2416] dark:text-amber-100/90",
  };
  const colorClass = colorMap[content.color ?? "yellow"];

  return (
    <div
      className={tw(
        "relative isolate h-full w-full rounded-[2px] p-4 shadow-md",
        colorClass
      )}
    >
      {/* Top adhesive strip stays flat against the desk while the lower body lifts. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[18px] rounded-t-[2px] bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0)_80%,rgba(0,0,0,0.025)_94%,transparent)] dark:bg-[linear-gradient(180deg,rgba(255,255,255,0.055),rgba(255,255,255,0.015)_80%,rgba(0,0,0,0.14)_94%,transparent)]"
      />
      <p className="font-hand text-sm wrap-break-word whitespace-pre-wrap">
        {content.content}
      </p>
      <PaperLighting kind="sticky" radius={2} />
    </div>
  );
};

export const StickyNoteCard = memo(StickyNoteCardComponent);
