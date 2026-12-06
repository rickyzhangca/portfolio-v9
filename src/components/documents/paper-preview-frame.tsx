import type { ReactNode } from "react";

export function PaperPreviewFrame({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div className="h-full w-full overflow-hidden rounded-[3px] bg-[color-mix(in_oklab,#fff,#14171f_var(--night-amount))] shadow-[0_2px_0_-0.5px_rgb(13_16_23/var(--night)),0_3px_0_-0.5px_rgb(255_255_255/calc(0.06*var(--night))),0_5px_0_-1.5px_rgb(10_12_18/var(--night)),0_6px_0_-1.5px_rgb(255_255_255/calc(0.04*var(--night))),0_14px_24px_rgb(0_0_0/calc(0.45*var(--night)))] outline-1 outline-[rgb(255_255_255/calc(0.08*var(--night)))] -outline-offset-1">
      {label ? (
        <p className="bg-background2 text-foreground1/60 mx-3 mt-2.5 mb-1 w-fit rounded-[2px] px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase">
          {label}
        </p>
      ) : null}
      {children}
    </div>
  );
}
