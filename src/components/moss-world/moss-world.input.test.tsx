import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MossRenderer, MossRenderFrameState } from "./moss-renderer";

const pauseLampMock = vi.hoisted(() => vi.fn());
const syncPausedLampNowMock = vi.hoisted(() => vi.fn());
const createMossRendererMock = vi.hoisted(() => vi.fn());
const captureDeskSnapshotMock = vi.hoisted(() =>
  vi.fn(() => document.createElement("canvas"))
);

vi.mock("@/components/lighting/desk-lamp", () => ({
  pauseLamp: pauseLampMock,
  syncPausedLampNow: syncPausedLampNowMock,
}));

vi.mock("./moss-renderer", () => ({
  createMossRenderer: createMossRendererMock,
}));

// happy-dom never upgrades NumberFlow's element; the year's roll is the
// browser's to check.
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: captureDeskSnapshotMock,
}));

import { MOSS_FLOOR, type MossCamera, worldToViewport } from "@/lib/moss-floor";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossWorld } from "./moss-world";

describe("MossWorld", () => {
  beforeEach(() => {
    pauseLampMock.mockReset();
    captureDeskSnapshotMock.mockClear();
    createMossRendererMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("zooms in place, swipes between projects and never pans the camera", async () => {
    vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(
      function (this: HTMLImageElement) {
        queueMicrotask(() => this.dispatchEvent(new Event("load")));
      }
    );
    const renderedStates: MossRenderFrameState[] = [];
    const mockRenderer: MossRenderer = {
      animated: false,
      canvas: document.createElement("canvas"),
      captureFrameBitmap: vi.fn().mockResolvedValue(null),
      destroy: vi.fn(),
      hitTestScreen: vi.fn(() => ({ u: 0.5, v: 0.5 })),
      render: vi.fn((state: MossRenderFrameState) => {
        renderedStates.push({
          ...state,
          camera: { ...state.camera },
        });
      }),
      resize: vi.fn(),
      setActiveMedia: vi.fn(),
    };
    createMossRendererMock.mockResolvedValue(mockRenderer);

    // Enable reduced motion so camera updates apply synchronously on the next frame.
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          addEventListener: vi.fn(),
          addListener: vi.fn(),
          dispatchEvent: vi.fn(),
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          onchange: null,
          removeEventListener: vi.fn(),
          removeListener: vi.fn(),
        }) as unknown as MediaQueryList
    );

    render(<MossWorld initialIndex={2} onRequestClose={vi.fn()} />);

    await waitFor(() => {
      expect(renderedStates.length).toBeGreaterThan(0);
    });

    // Under WebGPU the screen layer paints nothing: the GPU draws the screen beneath it.
    expect(
      document
        .querySelector("[data-moss-screen]")
        ?.classList.contains("bg-[#040507]")
    ).toBe(false);

    const stage = document.querySelector<HTMLElement>("[data-moss-stage]");
    expect(stage).not.toBeNull();

    // Wheel zoom in increases camera zoom.
    const beforeZoom = renderedStates.at(-1)?.camera.zoom ?? 1;
    const restX = renderedStates.at(-1)?.camera.centerX ?? 0;
    const restY = renderedStates.at(-1)?.camera.centerY ?? 0;
    const ipadAt = (camera: MossCamera | undefined) =>
      camera &&
      worldToViewport(
        MOSS_FLOOR.ipad.x,
        MOSS_FLOOR.ipad.y,
        camera,
        window.innerWidth,
        window.innerHeight
      );
    const ipadAtRest = ipadAt(renderedStates.at(-1)?.camera);
    fireEvent.wheel(stage as HTMLElement, {
      clientX: 600,
      clientY: 400,
      deltaY: -200,
    });
    await waitFor(() => {
      expect((renderedStates.at(-1)?.camera.zoom ?? 0) > beforeZoom).toBe(true);
    });
    // The wheel grows the iPad about its own centre, not around the cursor.
    const ipadZoomed = ipadAt(renderedStates.at(-1)?.camera);
    expect(ipadZoomed?.x).toBeCloseTo(ipadAtRest?.x ?? Number.NaN, 2);
    expect(ipadZoomed?.y).toBeCloseTo(ipadAtRest?.y ?? Number.NaN, 2);

    // Keyboard '0' resets zoom back to 1.
    fireEvent.keyDown(window, { key: "0" });
    await waitFor(() => {
      expect(renderedStates.at(-1)?.camera.zoom).toBeCloseTo(1, 3);
    });

    // Each project has one picture, so a clean tap on the screen leaves it.
    const setActiveMedia = vi.mocked(mockRenderer.setActiveMedia);
    setActiveMedia.mockClear();
    fireEvent.pointerDown(stage as HTMLElement, {
      button: 0,
      clientX: 500,
      clientY: 400,
      pointerId: 1,
      pointerType: "mouse",
    });
    fireEvent.pointerUp(stage as HTMLElement, {
      button: 0,
      clientX: 501,
      clientY: 401,
      pointerId: 1,
      pointerType: "mouse",
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(setActiveMedia).not.toHaveBeenCalled();

    // A quick drag to the right flicks to the previous project; the camera
    // stays where it rests.
    fireEvent.pointerDown(stage as HTMLElement, {
      button: 0,
      clientX: 500,
      clientY: 400,
      pointerId: 2,
      pointerType: "mouse",
    });
    fireEvent.pointerMove(stage as HTMLElement, {
      clientX: 560,
      clientY: 430,
      pointerId: 2,
      pointerType: "mouse",
    });
    fireEvent.pointerUp(stage as HTMLElement, {
      button: 0,
      clientX: 560,
      clientY: 430,
      pointerId: 2,
      pointerType: "mouse",
    });
    expect(setActiveMedia).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByText(mossProjects[1].title)).not.toBeNull();
    });
    expect(renderedStates.at(-1)?.camera.centerX).toBeCloseTo(restX, 3);
    expect(renderedStates.at(-1)?.camera.centerY).toBeCloseTo(restY, 3);
  });
});
