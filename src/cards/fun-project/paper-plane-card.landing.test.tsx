import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/markdown-renderer", () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

import { getRegisteredDeskCasters } from "@/components/lighting/desk-proxies";
import { LitPaperPlane } from "@/components/lighting/lit-plane";
import { PLANE_REST_ROTATE_DEG } from "@/lib/origami-plane";
import {
  PLANE_LANDING_DURATION_MS,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleLandingFlight,
} from "@/lib/plane-flight";
import { renderWithProviders } from "@/test-utils/test-helpers";
import { PaperPlaneCard } from "./paper-plane-card";

describe("PaperPlaneCard", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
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
