import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TimecarCardContent } from "@/cards/registry";
import * as deskLamp from "@/components/lighting/desk-lamp";
import { CanvasSessionContext } from "@/context/canvas-session";
import { OPEN_MS, RETURN_MS } from "@/lib/flux-charge";

vi.mock("@/assets/timecar/car-light.avif", () => ({
  default: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
}));

import { FluxCharge } from "./flux-charge";
import { TimecarCard } from "./timecar-card";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const content: TimecarCardContent = {
  image: PIXEL,
  image2x: PIXEL,
  normalMap: PIXEL,
  prtMap: PIXEL,
  surfaceMap: PIXEL,
};

const mockFluxFrames = () => {
  expect(FluxCharge).toBeDefined();
  let frameCallback: FrameRequestCallback | undefined;
  vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation(
    (callback) => {
      frameCallback = callback;
      return 1;
    }
  );
  vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(
    () => undefined
  );
  vi.spyOn(window, "matchMedia").mockReturnValue({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches: false,
    media: "",
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  });
  vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(
    () => undefined
  );
  vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(
    new Error("offline test")
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(PIXEL);
  const gradient = { addColorStop: vi.fn() };
  const context2d = new Proxy(
    {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
    },
    {
      get: (target, prop) =>
        prop in target ? target[prop as keyof typeof target] : vi.fn(),
      set: () => true,
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((
    kind: string
  ) =>
    kind === "2d"
      ? (context2d as unknown as CanvasRenderingContext2D)
      : null) as typeof HTMLCanvasElement.prototype.getContext);

  return {
    advance: (now: number) => act(() => frameCallback?.(now)),
    ready: () => waitFor(() => expect(frameCallback).toBeDefined()),
  };
};

describe("TimecarCard", () => {
  it("drops data-time-travel and room dim immediately when obscured", async () => {
    const frames = mockFluxFrames();
    const renderScene = (obscured: boolean) => (
      <div className="react-transform-component">
        <div className="canvas-entrance-item" data-testid="wrapper">
          <TimecarCard content={content} obscured={obscured} />
        </div>
      </div>
    );

    const { rerender } = render(renderScene(false));
    const button = screen.getByRole("button", {
      name: "Time travel to earlier portfolios",
    });
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 248, 117)
    );

    vi.spyOn(button, "matches").mockImplementation(
      (selector) => selector === ":focus-visible"
    );
    fireEvent.focus(button);
    await frames.ready();
    frames.advance(performance.now() + 500);

    const wrapper = screen.getByTestId("wrapper");
    expect(wrapper.hasAttribute("data-time-travel")).toBe(true);
    expect(
      document.querySelectorAll(
        ".react-transform-component > div[aria-hidden='true']"
      ).length
    ).toBeGreaterThan(0);

    // Opening a foreground item clears data-time-travel and dim layers at once.
    rerender(renderScene(true));
    expect(wrapper.hasAttribute("data-time-travel")).toBe(false);
    expect(
      document.querySelectorAll(
        ".react-transform-component > div[aria-hidden='true']"
      ).length
    ).toBe(0);

    // While obscured, focusing or hovering does not raise the car again.
    fireEvent.blur(button);
    fireEvent.focus(button);
    frames.advance(performance.now() + 1000);
    expect(wrapper.hasAttribute("data-time-travel")).toBe(false);
  });

  it("starts flashing on approach, while the timeline still owns the desk", async () => {
    const frames = mockFluxFrames();
    const openTimeMachine = vi.fn();
    const renderScene = (
      timeMachineOpen = false,
      timeMachineReturning = false
    ) => (
      <CanvasSessionContext.Provider
        value={{
          articleOpen: false,
          articleSource: null,
          canvasVisible: !timeMachineOpen,
          hasCanvas: true,
          openTimeMachine,
          timeMachineOpen,
          timeMachineReturning,
        }}
      >
        <div className="react-transform-component">
          <div className="canvas-entrance-item" data-testid="wrapper">
            <TimecarCard content={content} />
          </div>
        </div>
      </CanvasSessionContext.Provider>
    );
    const { rerender } = render(renderScene());
    const car = screen.getByRole("button", {
      name: "Time travel to earlier portfolios",
    });
    vi.spyOn(car, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 248, 117)
    );
    fireEvent.focus(car);
    await waitFor(() => expect(car.querySelector("canvas")).not.toBeNull());
    fireEvent.click(car);
    await frames.ready();
    const departure = performance.now() + 20;
    frames.advance(departure);
    // One ms past: (departure + OPEN_MS) - departure can round below OPEN_MS.
    frames.advance(departure + OPEN_MS + 1);
    expect(openTimeMachine).toHaveBeenCalledOnce();

    rerender(renderScene(true));
    const approach = departure + OPEN_MS + 1500;
    frames.advance(approach - 16);
    const wrapper = screen.getByTestId("wrapper");
    expect(wrapper.hasAttribute("data-time-travel")).toBe(false);

    vi.spyOn(deskLamp, "isLampPaused").mockReturnValue(true);
    const setFlare = vi.spyOn(deskLamp, "setLampFlare");
    rerender(renderScene(true, true));
    frames.advance(approach);
    expect(wrapper.hasAttribute("data-time-travel")).toBe(true);
    expect(setFlare).toHaveBeenLastCalledWith(null);

    rerender(renderScene(false, true));
    frames.advance(approach + RETURN_MS);
    frames.advance(approach + RETURN_MS + 16);
    expect(car.querySelector("div")?.style.opacity).toBe("");
  });
});
