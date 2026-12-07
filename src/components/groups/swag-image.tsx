import type { ButtonHTMLAttributes } from "react";
import { tw } from "@/lib/utils";
import type { SwagItem } from "@/types/canvas";

export const SWAG_TRIGGER_CLASS = "cursor-default border-0 bg-transparent p-0";

export const SwagImage = ({ swag }: { swag: SwagItem }) => (
  <img
    alt={swag.label}
    className="aspect-3/2 w-full object-contain brightness-[calc(1_-_0.16*var(--night))] contrast-[calc(1_+_0.02*var(--night))]"
    decoding="async"
    height={120}
    loading="lazy"
    src={swag.src}
    width={180}
  />
);

export interface SwagImageButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type"> {
  labelReady?: boolean;
  swag: SwagItem;
}

/**
 * Lightweight sticker trigger button that drives a single shared tooltip
 * instead of mounting a Base UI Tooltip instance per sticker.
 */
export const SwagImageButton = ({
  className,
  labelReady = false,
  swag,
  ...props
}: SwagImageButtonProps) => (
  <button
    className={
      className ? tw(SWAG_TRIGGER_CLASS, className) : SWAG_TRIGGER_CLASS
    }
    data-slot={labelReady ? "tooltip-trigger" : undefined}
    type="button"
    {...props}
  >
    <SwagImage swag={swag} />
  </button>
);
