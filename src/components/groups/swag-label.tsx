import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { useCallback, useEffect } from "react";
import type { SwagItem } from "@/types/canvas";

export interface SwagLabelProps {
  anchor: HTMLButtonElement;
  onClose: () => void;
  swag: SwagItem;
}

/**
 * Single shared tooltip anchored to whichever swag sticker is hovered,
 * focused, or tapped. Uses Base UI directly so anchor positioning stays lazy
 * inside this chunk without modifying the shared Tooltip wrapper.
 */
export const SwagLabel = ({ anchor, onClose, swag }: SwagLabelProps) => {
  useEffect(() => {
    const closeOnOutsideTap = (event: PointerEvent) => {
      if (
        event.pointerType !== "mouse" &&
        event.target instanceof Node &&
        !anchor.contains(event.target)
      ) {
        onClose();
      }
    };
    window.addEventListener("pointerdown", closeOnOutsideTap, true);
    return () =>
      window.removeEventListener("pointerdown", closeOnOutsideTap, true);
  }, [anchor, onClose]);

  const handleOpenChange = useCallback(
    (next: boolean, details: TooltipPrimitive.Root.ChangeEventDetails) => {
      if (next) {
        return;
      }
      // Base UI does not own the external anchor button as a trigger, so a
      // press on the anchor itself arrives as outside-press; let the anchor's
      // own pointer/click handlers toggle or dismiss it.
      if (
        details.reason === "outside-press" &&
        details.event?.target instanceof Node &&
        anchor.contains(details.event.target)
      ) {
        return;
      }
      onClose();
    },
    [anchor, onClose]
  );

  return (
    <TooltipPrimitive.Root onOpenChange={handleOpenChange} open>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner
          align="center"
          anchor={anchor}
          className="z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none"
          data-slot="tooltip-positioner"
          side="top"
          sideOffset={4}
        >
          <TooltipPrimitive.Popup
            className="bg-background1 outline-border relative flex h-(--popup-height,auto) w-(--popup-width,auto) origin-(--transform-origin) flex-col items-center gap-2 rounded-xl px-3 py-2 text-center text-balance shadow-2xl outline transition-[width,height,scale,opacity] not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] data-ending-style:scale-90 data-ending-style:opacity-0 data-instant:duration-0 data-starting-style:scale-90 data-starting-style:opacity-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]"
            data-slot="tooltip-popup"
          >
            <TooltipPrimitive.Viewport
              className="relative size-full overflow-clip px-(--viewport-inline-padding) py-1 [--viewport-inline-padding:--spacing(2)] **:data-current:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-current:opacity-100 **:data-current:transition-opacity **:data-current:data-ending-style:opacity-0 data-instant:transition-none **:data-previous:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:truncate **:data-previous:opacity-100 **:data-previous:transition-opacity **:data-previous:data-ending-style:opacity-0 **:data-current:data-starting-style:opacity-0 **:data-previous:data-starting-style:opacity-0"
              data-slot="tooltip-viewport"
            >
              <p>{swag.label}</p>
              {swag.caption ? (
                <p className="text-foreground2">{swag.caption}</p>
              ) : null}
            </TooltipPrimitive.Viewport>
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
};
