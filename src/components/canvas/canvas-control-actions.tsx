import { XIcon } from "@phosphor-icons/react";
import { GlassPopoverClose } from "@/components/liquid-glass/glass-popover";

interface CanvasControlActionsProps {
  onReset: () => void;
  isResetDisabled?: boolean;
  /** Names what it resets: only the open tab's settings ("Reset lighting"). */
  resetLabel: string;
}

/** The foot of a playground tab: reset its settings, or close the popover. */
export const CanvasControlActions = ({
  onReset,
  isResetDisabled,
  resetLabel,
}: CanvasControlActionsProps) => (
  <div className="flex items-center gap-2">
    <button
      // The popover's quiet button: a soft pill in the glass's own tone.
      className="h-10 flex-1 rounded-full bg-current/10 px-5 text-sm font-medium transition-[background-color,scale] duration-150 hover:bg-current/15 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40"
      disabled={isResetDisabled}
      onClick={onReset}
      type="button"
    >
      {resetLabel}
    </button>
    <GlassPopoverClose aria-label="Close playground" className="!w-10 !px-0">
      <XIcon weight="bold" />
    </GlassPopoverClose>
  </div>
);
