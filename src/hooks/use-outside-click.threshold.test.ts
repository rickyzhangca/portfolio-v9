import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOutsideClick } from "./use-outside-click";

describe("useOutsideClick", () => {
  let onClickOutsideMock: () => void;
  let container: HTMLDivElement;
  let excludedElement: HTMLDivElement;
  let outsideElement: HTMLDivElement;

  beforeEach(() => {
    onClickOutsideMock = vi.fn();
    container = document.createElement("div");
    container.setAttribute("data-testid", "container");
    excludedElement = document.createElement("div");
    excludedElement.setAttribute("data-no-collapse", "");
    outsideElement = document.createElement("div");
    outsideElement.setAttribute("data-testid", "outside");
    document.body.appendChild(container);
    document.body.appendChild(excludedElement);
    document.body.appendChild(outsideElement);
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("does not call onClickOutside when movement exceeds threshold", () => {
    renderHook(() =>
      useOutsideClick({
        isActive: true,
        onClickOutside: onClickOutsideMock,
        moveThreshold: 5,
      })
    );

    // Start at (0, 0)
    const downEvent = new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    outsideElement.dispatchEvent(downEvent);

    // End at (10, 0) - moved 10px, exceeds threshold of 5
    const upEvent = new PointerEvent("pointerup", {
      bubbles: true,
      button: 0,
      clientX: 10,
      clientY: 0,
    });
    document.dispatchEvent(upEvent);

    expect(onClickOutsideMock).not.toHaveBeenCalled();
  });

  it("calls onClickOutside when movement is below threshold", () => {
    renderHook(() =>
      useOutsideClick({
        isActive: true,
        onClickOutside: onClickOutsideMock,
        moveThreshold: 10,
      })
    );

    // Start at (0, 0)
    const downEvent = new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    outsideElement.dispatchEvent(downEvent);

    // End at (5, 0) - moved 5px, below threshold of 10
    const upEvent = new PointerEvent("pointerup", {
      bubbles: true,
      button: 0,
      clientX: 5,
      clientY: 0,
    });
    document.dispatchEvent(upEvent);

    expect(onClickOutsideMock).toHaveBeenCalledTimes(1);
  });

  it("does not treat pointer cancellation as a click", () => {
    renderHook(() =>
      useOutsideClick({
        isActive: true,
        onClickOutside: onClickOutsideMock,
      })
    );

    // Start at (0, 0)
    const downEvent = new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    outsideElement.dispatchEvent(downEvent);

    // Cancel the pointer
    const cancelEvent = new PointerEvent("pointercancel", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    document.dispatchEvent(cancelEvent);

    expect(onClickOutsideMock).not.toHaveBeenCalled();
  });

  it("removes listeners when isActive changes to false", () => {
    const { rerender } = renderHook(
      ({ isActive }) =>
        useOutsideClick({
          isActive,
          onClickOutside: onClickOutsideMock,
        }),
      { initialProps: { isActive: true } }
    );

    // Deactivate
    rerender({ isActive: false });

    // Simulate click - should not trigger
    const downEvent = new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    outsideElement.dispatchEvent(downEvent);

    const upEvent = new PointerEvent("pointerup", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    document.dispatchEvent(upEvent);

    expect(onClickOutsideMock).not.toHaveBeenCalled();
  });
});
