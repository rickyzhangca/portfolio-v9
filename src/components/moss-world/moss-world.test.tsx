import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FunProjectGroup } from "@/components/groups/fun-project-group";
import { lightingModeAtom } from "@/context/atoms";
import { CanvasSessionContext } from "@/context/canvas-session";
import { mossProjects } from "@/scenes/data/moss-projects";
import {
  createMockFunStack,
  renderWithProviders,
} from "@/test-utils/test-helpers";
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

vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: captureDeskSnapshotMock,
}));

import { MossWorld } from "./moss-world";

const mockFrameClock = () => {
  let now = 0;
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    id += 1;
    pending.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((key) => {
    pending.delete(key);
  });
  return (ms: number) => {
    now = ms;
    const callbacks = [...pending.values()];
    pending.clear();
    act(() => {
      for (const callback of callbacks) {
        callback(now);
      }
    });
  };
};

const mockAnimatedRenderer = () => {
  const draw = vi.fn<(state: MossRenderFrameState) => void>();
  const renderer: MossRenderer = {
    animated: true,
    canvas: document.createElement("canvas"),
    captureFrameBitmap: vi.fn().mockResolvedValue(null),
    destroy: vi.fn(),
    hitTestScreen: vi.fn(() => null),
    render: draw,
    resize: vi.fn(),
    setActiveMedia: vi.fn(),
  };
  createMossRendererMock.mockResolvedValue(renderer);
  return { draw, renderer };
};

describe("MossWorld", () => {
  beforeEach(() => {
    pauseLampMock.mockReset();
    captureDeskSnapshotMock.mockClear();
    createMossRendererMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens in the desk's night mode and redraws when the scheme changes", async () => {
    const frame = mockFrameClock();
    const { draw, renderer } = mockAnimatedRenderer();
    const store = createStore();
    store.set(lightingModeAtom, "nocturne");
    render(
      <Provider store={store}>
        <MossWorld initialIndex={0} onRequestClose={vi.fn()} />
      </Provider>
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
    frame(0);
    expect(draw.mock.lastCall?.[0].night).toBe(true);
    act(() => store.set(lightingModeAtom, "lamp"));
    frame(16);
    expect(draw.mock.lastCall?.[0].night).toBe(false);
    expect(createMossRendererMock).toHaveBeenCalledTimes(1);
  });

  it("links the project title to its destination and preserves stats and fallback glass", async () => {
    const onRequestClose = vi.fn();
    const { unmount } = render(
      <MossWorld initialIndex={2} onRequestClose={onRequestClose} />
    );

    const [, , project] = mossProjects;
    expect(screen.getByText(project.title)).not.toBeNull();
    expect(screen.getByText(project.summary)).not.toBeNull();
    expect(screen.getByText(project.stats ?? "")).not.toBeNull();

    const heading = screen.getByRole("heading", {
      level: 2,
      name: project.title,
    });
    const titleLink = within(heading).getByRole("link", {
      name: project.title,
    });
    expect(titleLink.getAttribute("href")).toBe(
      "https://apple-summary-slides.vercel.app/"
    );
    expect(titleLink.getAttribute("target")).toBe("_blank");
    expect(screen.getAllByRole("link")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Octicons Extended" }));
    expect(
      screen
        .getByRole("link", { name: "Octicons Extended" })
        .getAttribute("href")
    ).toBe(
      "https://www.figma.com/community/file/1150065417044869754/octicons-extended"
    );

    await waitFor(() => {
      expect(document.querySelector("[data-moss-fallback]")).not.toBeNull();
    });

    // Fallback mode applies CSS backdrop-filter glass styling on the Close button while details float cardless.
    expect(
      document
        .querySelector("[data-moss-back]")
        ?.classList.contains("moss-hud-fallback")
    ).toBe(true);

    expect(pauseLampMock).toHaveBeenCalledWith(true, "moss-world");
    unmount();
    expect(pauseLampMock).toHaveBeenCalledWith(false, "moss-world");
  });

  it("switches projects via the 9-icon dock, arrow keys, and digit keys", () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={0} onRequestClose={onRequestClose} />);

    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();

    // All 9 mini app icons render in the dock with aria-current on the active project.
    const dockButtons = document.querySelectorAll<HTMLButtonElement>(
      "[data-moss-dock-item]"
    );
    expect(dockButtons.length).toBe(9);
    expect(dockButtons[0]?.getAttribute("aria-current")).toBe("true");
    expect(dockButtons[4]?.getAttribute("aria-current")).toBeNull();

    // Clicking icon 5 ("fig-kiwi-toolbox") switches directly.
    fireEvent.click(
      screen.getByRole("button", { name: mossProjects[4].title })
    );
    expect(screen.getByText(mossProjects[4].title)).not.toBeNull();
    expect(dockButtons[4]?.getAttribute("aria-current")).toBe("true");
    expect(dockButtons[0]?.getAttribute("aria-current")).toBeNull();

    // Jump to project 1, then wrap backward to project 9 via ArrowLeft.
    fireEvent.keyDown(window, { key: "1" });
    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText(mossProjects[8].title)).not.toBeNull();
    expect(dockButtons[8]?.getAttribute("aria-current")).toBe("true");

    // ArrowRight wraps forward from 9 to 1.
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();
    expect(dockButtons[0]?.getAttribute("aria-current")).toBe("true");

    // Digit keys jump directly to a project.
    fireEvent.keyDown(window, { key: "8" });
    expect(screen.getByText(mossProjects[7].title)).not.toBeNull();
    expect(dockButtons[7]?.getAttribute("aria-current")).toBe("true");
  });

  it("cycles the fallback screen without rendering a slide tab list", async () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={7} onRequestClose={onRequestClose} />);

    await waitFor(() => {
      expect(
        document.querySelector("[data-moss-fallback-screen]")
      ).not.toBeNull();
    });

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(
      screen.getByAltText("Mirror Actual Size — Actual size wrapper")
    ).not.toBeNull();

    const nextSlide = screen.getByRole("button", {
      name: "Next project slide",
    });
    fireEvent.click(nextSlide);
    expect(
      screen.getByAltText("Mirror Actual Size — Default Figma Mirror fit")
    ).not.toBeNull();

    fireEvent.click(nextSlide);
    expect(
      screen.getByAltText("Mirror Actual Size — Actual size wrapper")
    ).not.toBeNull();
  });

  it("uses one loop, pacing ambient ASCII but rendering camera input on the next refresh", async () => {
    const frame = mockFrameClock();
    const advance = (tick: number) => frame((tick * 1000) / 120);
    const { draw, renderer } = mockAnimatedRenderer();
    const { unmount } = render(
      <MossWorld initialIndex={0} onRequestClose={vi.fn()} />
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());

    for (let tick = 0; tick < 120; tick += 1) {
      advance(tick);
    }
    expect(draw).toHaveBeenCalledTimes(30);
    advance(120);
    draw.mockClear();
    fireEvent.keyDown(window, { key: "+" });
    for (let tick = 121; tick <= 128; tick += 1) {
      advance(tick);
    }
    expect(draw).toHaveBeenCalledTimes(8);
    expect(draw.mock.calls[0]?.[0].camera.zoom).toBeGreaterThan(1);
    unmount();
    advance(129);
    expect(draw).toHaveBeenCalledTimes(8);
  });

  it("moves through clear air, then retraces the current altitude if takeoff is interrupted inside cloud", async () => {
    const frame = mockFrameClock();
    const { draw, renderer } = mockAnimatedRenderer();
    const desk = document.createElement("div");
    const wrapper = desk.appendChild(document.createElement("div"));
    wrapper.className = "react-transform-wrapper";
    const onAscentComplete = vi.fn();
    const onRequestClose = vi.fn();
    render(
      <MossWorld
        canvasWindow={{ current: desk }}
        deskHidden={false}
        initialIndex={0}
        onAscentComplete={onAscentComplete}
        onRequestClose={onRequestClose}
      />
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
    const cloud = () => draw.mock.lastCall?.[0].transition?.skyProgress;
    frame(0);
    const ground = wrapper.style.transform;
    frame(450);
    expect(cloud()).toBe(0);
    expect(wrapper.style.transform).not.toBe(ground);
    frame(1150);
    const inCloud = cloud();
    const midFlight = wrapper.style.transform;
    expect(inCloud).toBeGreaterThan(0);
    expect(inCloud).toBeLessThan(1);
    fireEvent.keyDown(window, { key: "Escape" });
    frame(1150);
    expect(cloud()).toBe(inCloud);
    expect(wrapper.style.transform).toBe(midFlight);
    expect(wrapper.style.opacity).toBe("1");
    frame(2000);
    expect(cloud()).toBe(0);
    expect(wrapper.style.transform).not.toBe(ground);
    expect(onRequestClose).not.toHaveBeenCalled();
    // Only the rest of the descent remains (a full one would end at 3550).
    frame(2600);
    expect(onRequestClose).toHaveBeenCalledOnce();
    expect(onAscentComplete).not.toHaveBeenCalled();
    expect(desk.hasAttribute("data-moss-flight")).toBe(false);
  });

  it("handles wheel zoom, drag pan, screen tap vs drag, and keyboard zoom/reset with WebGPU renderer", async () => {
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

    // Under WebGPU, HUD stays transparent so the GPU Liquid Glass pass shines through.
    expect(
      document
        .querySelector("[data-moss-hud]")
        ?.classList.contains("bg-transparent")
    ).toBe(true);

    const stage = document.querySelector<HTMLElement>("[data-moss-stage]");
    expect(stage).not.toBeNull();

    // Wheel zoom in increases camera zoom.
    const beforeZoom = renderedStates.at(-1)?.camera.zoom ?? 1;
    fireEvent.wheel(stage as HTMLElement, {
      clientX: 600,
      clientY: 400,
      deltaY: -200,
    });
    await waitFor(() => {
      expect((renderedStates.at(-1)?.camera.zoom ?? 0) > beforeZoom).toBe(true);
    });

    // Keyboard '0' resets zoom back to 1.
    fireEvent.keyDown(window, { key: "0" });
    await waitFor(() => {
      expect(renderedStates.at(-1)?.camera.zoom).toBeCloseTo(1, 3);
    });

    // Clean tap on multi-slide project iPad screen cycles to next slide.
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
    expect(setActiveMedia).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.anything()
    );

    // Dragging past threshold pans the camera without toggling the slide.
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
    expect(setActiveMedia).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape key and Back button click", () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={0} onRequestClose={onRequestClose} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(onRequestClose.mock.calls[0]?.[0]).toBeInstanceOf(HTMLCanvasElement);

    const onRequestCloseBack = vi.fn();
    render(<MossWorld initialIndex={1} onRequestClose={onRequestCloseBack} />);
    const backButtons = screen.getAllByRole("button", {
      name: "Back to desk",
    });
    const lastBackButton = backButtons.at(-1);
    expect(lastBackButton).not.toBeUndefined();
    fireEvent.click(lastBackButton as HTMLElement);
    expect(onRequestCloseBack).toHaveBeenCalledTimes(1);
  });

  it("launches Moss World from FunProjectGroup keycaps while ignoring drags", () => {
    const openMossWorld = vi.fn();
    const onToggleExpanded = vi.fn();
    const item = createMockFunStack("fun-moss");
    item.card.content.items.push(
      { ...item.card.content.items[0], title: "Second project" },
      { ...item.card.content.items[0], title: "Third project" }
    );

    const { container } = renderWithProviders(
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
          onToggleExpanded={onToggleExpanded}
          repulsionOffset={{ x: 0, y: 0 }}
          scale={1}
        />
      </CanvasSessionContext.Provider>
    );

    const keycap2 = container.querySelector<HTMLElement>(
      '[data-keycap-index="2"]'
    );
    expect(keycap2).not.toBeNull();
    vi.spyOn(keycap2 as HTMLElement, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 200, 40, 40)
    );

    // Dragging past 6px must not open Moss World.
    fireEvent.pointerDown(keycap2 as HTMLElement, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2 as HTMLElement, {
      button: 0,
      clientX: 140,
      clientY: 220,
    });
    expect(openMossWorld).not.toHaveBeenCalled();

    // Tapping keycap index 2 opens project 2 at its center.
    fireEvent.pointerDown(keycap2 as HTMLElement, {
      button: 0,
      clientX: 120,
      clientY: 220,
    });
    fireEvent.pointerUp(keycap2 as HTMLElement, {
      button: 0,
      clientX: 121,
      clientY: 221,
    });
    expect(openMossWorld).toHaveBeenCalledTimes(1);
    expect(openMossWorld.mock.calls[0]?.[0]).toBe(2);
    expect(openMossWorld.mock.calls[0]?.[1]).toEqual({ x: 120, y: 220 });
    expect(onToggleExpanded).not.toHaveBeenCalled();

    // Pressing Enter on the focused card opens project 0.
    const cardButton = screen.getByRole("button", {
      name: "Toggle fun projects",
    });
    fireEvent.keyDown(cardButton, { key: "Enter" });
    expect(openMossWorld).toHaveBeenCalledTimes(2);
    expect(openMossWorld.mock.calls[1]?.[0]).toBe(0);
  });
});
