import type { ReactNode } from "react";

export function PaperPreviewFrame({
  label,
  children,
  overflow = false,
}: {
  label?: string;
  children: ReactNode;
  /**
   * Let the page run past the card's own box: the projection around it clips
   * and fades the preview, which on compact cards ends below this box.
   */
  overflow?: boolean;
}) {
  return (
    // Clear: the projection's paper surface lies under it. The reader page
    // may bleed past the card's sides, and only its blank margins overhang.
    <div
      className={
        overflow
          ? "h-full w-full overflow-visible"
          : "h-full w-full overflow-hidden"
      }
    >
      {label ? (
        <p className="bg-background2 text-foreground1/60 mx-2 mt-2 mb-1 w-fit rounded-[2px] px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase">
          {label}
        </p>
      ) : null}
      {children}
    </div>
  );
}
