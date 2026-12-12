import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverTrigger,
} from "@/components/liquid-glass/glass-popover";
import { CanvasControlActions } from "./canvas-control-actions";

const renderInPopover = (
  props: { isResetDisabled?: boolean; onReset?: () => void } = {},
  onOpenChange = vi.fn()
) => {
  render(
    <GlassPopover onOpenChange={onOpenChange} open>
      <GlassPopoverTrigger aria-label="Open">Open</GlassPopoverTrigger>
      <GlassPopoverContent aria-label="Playground">
        <CanvasControlActions
          isResetDisabled={props.isResetDisabled}
          onReset={props.onReset ?? vi.fn()}
          resetLabel="Reset lighting"
        />
      </GlassPopoverContent>
    </GlassPopover>
  );
  return onOpenChange;
};

describe("CanvasControlActions", () => {
  it("resets the tab's settings", () => {
    const onReset = vi.fn();
    renderInPopover({ onReset });

    const reset = screen.getByRole("button", { name: "Reset lighting" });
    expect(reset.getAttribute("type")).toBe("button");
    fireEvent.click(reset);

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("disables reset while nothing has changed", () => {
    const onReset = vi.fn();
    renderInPopover({ isResetDisabled: true, onReset });

    const reset = screen.getByRole("button", { name: "Reset lighting" });
    expect(reset.getAttribute("disabled")).toBe("");
    fireEvent.click(reset);
    expect(onReset).not.toHaveBeenCalled();
  });

  it("closes the popover from the button beside reset", () => {
    const onOpenChange = renderInPopover();

    fireEvent.click(screen.getByRole("button", { name: "Close playground" }));

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });
});
