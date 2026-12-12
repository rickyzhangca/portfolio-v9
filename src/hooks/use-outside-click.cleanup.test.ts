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

  it("removes listeners on unmount", () => {
    const { unmount } = renderHook(() =>
      useOutsideClick({
        isActive: true,
        onClickOutside: onClickOutsideMock,
      })
    );

    unmount();

    // Simulate click after unmount - should not trigger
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

  it("uses default move threshold when not specified", () => {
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

    // End at (5, 0) - moved 5px, below default threshold of 6
    const upEvent = new PointerEvent("pointerup", {
      bubbles: true,
      button: 0,
      clientX: 5,
      clientY: 0,
    });
    document.dispatchEvent(upEvent);

    expect(onClickOutsideMock).toHaveBeenCalledTimes(1);
  });

  it("uses default excluded selectors when not specified", () => {
    renderHook(() =>
      useOutsideClick({
        isActive: true,
        onClickOutside: onClickOutsideMock,
      })
    );

    // Simulate click on excluded element (data-no-collapse is default)
    const downEvent = new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    excludedElement.dispatchEvent(downEvent);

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
