import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FunProjectGroup } from "@/components/groups/fun-project-group";
import * as litSurface from "@/components/lighting/lit-surface";
import { deskLampAtom } from "@/context/atoms";
import { CanvasSessionContext } from "@/context/canvas-session";
import { PLANE_LAUNCH_HANDOFF_MS } from "@/lib/plane-flight";
import { MockProvider } from "@/test-utils/mock-provider";
import { renderWithDesktopCanvas } from "@/test-utils/render-desktop-canvas";
import {
  createMockFunStack,
  renderWithProviders,
} from "@/test-utils/test-helpers";
import { PaperPlaneCard } from "./paper-plane-card";

const CLIP_URL_PATTERN = /^url\(/u;

describe("PaperPlaneCard", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders Ricky's handwriting inside the upper-wing clip group without a lower-wing sketch", () => {
    const onWarmProjects = vi.fn();
    const onMeasure = vi.fn();
    const { container } = renderWithProviders(
      <PaperPlaneCard onMeasure={onMeasure} onWarmProjects={onWarmProjects} />
    );

    const ink = container.querySelector("svg image");
    expect(ink).not.toBeNull();
    expect(ink?.getAttribute("clip-path")).toBeNull();
    expect(ink?.parentElement?.tagName.toLowerCase()).toBe("g");
    expect(ink?.parentElement?.getAttribute("clip-path")).toMatch(
      CLIP_URL_PATTERN
    );
    // No fallback font text or lower-wing wireframe circles remain.
    expect(container.querySelector("svg text")).toBeNull();
    expect(container.querySelector("svg circle")).toBeNull();

    const root = container.querySelector<HTMLElement>("[data-paper-plane]");
    expect(root).not.toBeNull();
    fireEvent.pointerEnter(root as HTMLElement);
    expect(onWarmProjects).toHaveBeenCalledTimes(1);
    expect(onMeasure).toHaveBeenCalled();
  });

  it("launches the takeoff flight before opening Moss World and debounces double clicks", () => {
    vi.useFakeTimers();
    const openMossWorld = vi.fn();
    const item = createMockFunStack("fun-plane");

    renderWithDesktopCanvas(
      <CanvasSessionContext.Provider
        value={{
          articleOpen: false,
          articleSource: null,
          canvasVisible: true,
          hasCanvas: true,
          openMossWorld,
        }}
      >
        <FunProjectGroup
          dragDisabled={false}
          item={item}
          onBringToFront={vi.fn()}
          onPositionUpdate={vi.fn()}
          repulsionOffset={{ x: 0, y: 0 }}
          scale={1}
        />
      </CanvasSessionContext.Provider>
    );

    const button = screen.getByRole("button", { name: "Toggle fun projects" });
    fireEvent.pointerDown(button, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(button, { button: 0, clientX: 120, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(PLANE_LAUNCH_HANDOFF_MS);
    });
    expect(openMossWorld).not.toHaveBeenCalled();

    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyDown(button, { key: "Enter" });

    // Plane launches first before Moss World mounts.
    expect(openMossWorld).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(PLANE_LAUNCH_HANDOFF_MS);
    });

    expect(openMossWorld).toHaveBeenCalledExactlyOnceWith(button);
  });

  it("holds the plane near its live hover height instead of sinking during a long press", async () => {
    const runSurface = vi
      .spyOn(litSurface, "runLitSurface")
      .mockReturnValue(() => undefined);
    const store = createStore();
    store.set(deskLampAtom, true);
    const renderPlane = (launchTick: number) => (
      <Provider store={store}>
        <PaperPlaneCard launchTick={launchTick} />
      </Provider>
    );
    const { container, rerender } = render(renderPlane(0), {
      wrapper: MockProvider,
    });
    await waitFor(() => expect(runSurface).toHaveBeenCalledOnce());
    const step = runSurface.mock.calls[0]?.[0].step;
    const plane = container.querySelector("[data-paper-plane]");
    if (!(step && plane)) {
      throw new Error("Missing paper plane or its frame callback");
    }

    const advance = (frames: number) => {
      let frame: readonly number[] = [];
      for (let i = 0; i < frames; i += 1) {
        frame = step(1 / 60);
      }
      return frame[0];
    };

    fireEvent.pointerEnter(plane, { pointerType: "mouse" });
    const hoverHeight = advance(100);
    expect(hoverHeight).toBeGreaterThan(60);

    fireEvent.pointerDown(plane, { button: 0, pointerType: "mouse" });
    const pressedHeight = advance(30);
    expect(hoverHeight - pressedHeight).toBeGreaterThan(0);
    expect(hoverHeight - pressedHeight).toBeLessThan(7);
    expect(advance(120)).toBeCloseTo(pressedHeight);

    fireEvent.pointerCancel(plane, { pointerType: "mouse" });
    expect(advance(15)).toBeGreaterThan(pressedHeight);

    fireEvent.pointerDown(plane, { button: 0, pointerType: "mouse" });
    const launchHeight = advance(6);
    fireEvent.pointerUp(plane, { button: 0, pointerType: "mouse" });
    rerender(renderPlane(1));
    // GPU flight setup may take hundreds of milliseconds. The visible desk
    // surface must retain the launch pose throughout that unpainted interval.
    expect(advance(30)).toBeCloseTo(launchHeight);
    fireEvent.pointerLeave(plane, { pointerType: "mouse" });
    expect(advance(30)).toBeCloseTo(launchHeight);
  });
});
