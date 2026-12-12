import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemEntranceContext } from "@/context/canvas-entrance";
import { COLLAPSED_POSITIONS } from "@/lib/card-layout";
import { CardStack } from "./card-group";
import { base, callbacks } from "./card-group-test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CardStack", () => {
  beforeEach(() => vi.useFakeTimers());
  it("mounts its papers tucked in the folder, so they rise with it", () => {
    const actions = callbacks();
    const { container } = render(
      <Provider>
        <ItemEntranceContext.Provider value={{ delayMs: 200, started: false }}>
          <CardStack {...base} {...actions} isExpanded={false} />
        </ItemEntranceContext.Provider>
      </Provider>
    );
    const card = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="one"] > div'
    );
    expect(card?.style.opacity).toBe("1");
  });

  it("starts cards beyond the collapsed pair in the stack before they fan out", () => {
    const actions = callbacks();
    const { container, rerender } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(
      container.querySelector('[data-repulsion-card-id="three"]')
    ).toBeNull();
    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded />
      </Provider>
    );
    const third = container.querySelector<HTMLElement>(
      '[data-repulsion-card-id="three"] > div'
    );
    const [, stacked] = COLLAPSED_POSITIONS;
    expect(third?.style.transform).toContain(`translateX(${stacked.x}px)`);
    expect(third?.style.transform).toContain(`translateY(${stacked.y}px)`);
    expect(third?.style.opacity).toBe("1");
  });

  it("renders previews with lazy images and exposes keyboard expansion", () => {
    const actions = callbacks();
    const { rerender } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    expect(cover.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(cover, { key: "Enter" });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
    rerender(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={true} />
      </Provider>
    );
    expect(cover.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen
        .getAllByRole("img", { name: "Test" })
        .every((image) => image.getAttribute("loading") === "lazy")
    ).toBe(true);
    fireEvent.keyDown(cover, { key: " " });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(2);
  });

  it("toggles a click, but not a cancelled pointer or a moved gesture", () => {
    const actions = callbacks();
    render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerCancel(cover);
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 100, clientY: 100 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).not.toHaveBeenCalled();
    fireEvent.pointerDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(cover, { clientX: 10, clientY: 10 });
    expect(actions.onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("commits dragged coordinates and releases the parent panning lock", () => {
    const actions = callbacks();
    const { unmount } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    const cover = screen.getByRole("button", { name: "Toggle Test Company" });
    fireEvent.mouseDown(cover, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(window, { clientX: 40, clientY: 50 });
    fireEvent.mouseUp(window);
    expect(actions.onBringToFront).toHaveBeenCalledTimes(1);
    expect(actions.onPositionUpdate).toHaveBeenCalledWith({ x: 50, y: 70 });
    expect(actions.onDragEnd).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not schedule rearrangement tracking when unmounted during a drag", () => {
    const actions = callbacks();
    const { unmount } = render(
      <Provider>
        <CardStack {...base} {...actions} isExpanded={false} />
      </Provider>
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.mouseDown(
      screen.getByRole("button", { name: "Toggle Test Company" }),
      { button: 0, clientX: 10, clientY: 10 }
    );
    fireEvent.mouseMove(window, { clientX: 40, clientY: 50 });
    unmount();
    expect(actions.onDragEnd).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
