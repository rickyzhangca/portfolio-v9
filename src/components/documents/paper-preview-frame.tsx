import type { ReactNode } from "react";

export function PaperPreviewFrame({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div className="h-full w-full overflow-hidden rounded-[3px] bg-white transition-colors duration-300 dark:bg-[#14171f] dark:shadow-[0_2px_0_-0.5px_#0d1017,0_3px_0_-0.5px_rgba(255,255,255,0.06),0_5px_0_-1.5px_#0a0c12,0_6px_0_-1.5px_rgba(255,255,255,0.04),0_14px_24px_rgba(0,0,0,0.45)] dark:outline-1 dark:-outline-offset-1 dark:outline-white/[0.08]">
      {label ? (
        <p className="bg-background2 text-foreground1/60 mx-3 mt-2.5 mb-1 w-fit rounded-[2px] px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase">
          {label}
        </p>
      ) : null}
      {children}
    </div>
  );
}
