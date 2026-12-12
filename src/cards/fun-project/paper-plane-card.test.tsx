import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/markdown-renderer", () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { getRegisteredDeskCasters } from "@/components/lighting/desk-proxies";
import { LitPaperPlane } from "@/components/lighting/lit-plane";
import * as litSurface from "@/components/lighting/lit-surface";
import { deskLampAtom } from "@/context/atoms";
import { CanvasSessionContext } from "@/context/canvas-session";
import { PLANE_REST_ROTATE_DEG } from "@/lib/origami-plane";
import {
  PLANE_LANDING_DURATION_MS,
  PLANE_LAUNCH_HANDOFF_MS,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleLandingFlight,
} from "@/lib/plane-flight";
import { MockProvider } from "@/test-utils/mock-provider";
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
    item.card.content.entry = "plane";

    renderWithProviders(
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
          isExpanded={false}
          item={item}
          onBringToFront={vi.fn()}
          onPositionUpdate={vi.fn()}
          onToggleExpanded={vi.fn()}
          repulsionOffset={{ x: 0, y: 0 }}
          scale={1}
        />
      </CanvasSessionContext.Provider>
    );

    const button = screen.getByRole("button", { name: "Toggle fun projects" });
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyDown(button, { key: "Enter" });

    // Plane launches first before Moss World mounts.
    expect(openMossWorld).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(PLANE_LAUNCH_HANDOFF_MS);
    });

    expect(openMossWorld).toHaveBeenCalledTimes(1);
    expect(openMossWorld.mock.calls[0]?.[0]).toBe(0);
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

  it("rotates around center so landing target matches the resting plane without a vertical jump", () => {
    const { container } = renderWithProviders(<PaperPlaneCard />);
    const planeEl = container.querySelector<HTMLElement>("[data-paper-plane]");
    expect(planeEl).not.toBeNull();
    expect(planeEl?.className).toContain("origin-center");
    expect(planeEl?.className).not.toContain("origin-top-left");

    const target = { x: 872, y: 674 };
    const finalPose = sampleLandingFlight(PLANE_LANDING_DURATION_MS, target, {
      height: 900,
      width: 1440,
    });
    expect(finalPose.x).toBe(target.x);
    expect(finalPose.y).toBe(target.y);
    expect(finalPose.z).toBe(0);
    expect(finalPose.pitch).toBe(0);
    expect(finalPose.roll).toBe(REST_ROLL_RAD);
    expect(finalPose.yaw).toBeCloseTo((PLANE_REST_ROTATE_DEG * Math.PI) / 180);
  });

  it("does not register a rectangular DeskCaster proxy onto neighboring cards", () => {
    const beforeCount = getRegisteredDeskCasters().size;
    const interactionRef = {
      current: {
        away: false,
        hovered: false,
        livePose: REST_LOCAL_POSE,
        pressedPose: null,
        takeoffPose: null,
      },
    };
    const { unmount } = renderWithProviders(
      <div>
        <LitPaperPlane
          interactionRef={interactionRef}
          onReady={vi.fn()}
          variant="arrowhead"
          wakeSignal={0}
        />
      </div>
    );
    expect(getRegisteredDeskCasters().size).toBe(beforeCount);
    unmount();
  });
});
