import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/markdown-renderer", () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { getRegisteredDeskCasters } from "@/components/lighting/desk-proxies";
import { LitPaperPlane } from "@/components/lighting/lit-plane";
import { CanvasSessionContext } from "@/context/canvas-session";
import { PLANE_REST_ROTATE_DEG } from "@/lib/origami-plane";
import {
  PLANE_LANDING_DURATION_MS,
  PLANE_LAUNCH_HANDOFF_MS,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleLandingFlight,
} from "@/lib/plane-flight";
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
        pressed: false,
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
