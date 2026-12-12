import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  lampConfigAtom,
  lightingModeAtom,
  renderOverlaysAtom,
  renderPassAtom,
} from "@/context/atoms";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import { NO_RENDER_OVERLAYS } from "@/lib/render-pass";
import { CanvasControlPanel } from "./canvas-control-panel";
import {
  InPopover,
  renderPanel,
  resetButton,
} from "./canvas-control-panel-test-helpers";

// happy-dom never upgrades NumberFlow's custom element, which React then
// calls into; the digits' motion is the browser's to check.
vi.mock("@number-flow/react", () => ({
  default: ({ suffix, value }: { suffix?: string; value: number }) => (
    <span>
      {value}
      {suffix}
    </span>
  ),
}));

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 200, 200)
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("gives the night strip its own height and colour temperature", () => {
  const store = createStore();
  store.set(lightingModeAtom, "lamp");
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  expect(screen.queryByRole("slider", { name: "Light direction" })).toBeNull();

  act(() => store.set(lightingModeAtom, "nocturne"));
  expect(screen.queryByRole("slider", { name: "Room dim" })).toBeNull();
  for (const label of ["Height", "Colour temperature", "Backlight glow"]) {
    fireEvent.keyDown(screen.getByRole("slider", { name: label }), {
      key: "ArrowRight",
    });
  }
  let config = store.get(lampConfigAtom);
  expect(config.nocturneElevationPx).toBe(
    DEFAULT_LAMP_CONFIG.nocturneElevationPx + 6
  );
  expect(config.nocturneKelvin).toBe(DEFAULT_LAMP_CONFIG.nocturneKelvin + 100);
  expect(config.nocturneGlow).toBeCloseTo(
    DEFAULT_LAMP_CONFIG.nocturneGlow + 0.05
  );

  // The dial sets only the direction: the mocked dial is 200px across,
  // centred at (100, 100), so pressing straight below the middle points the
  // light up the screen from the bottom edge.
  const dial = screen.getByRole("slider", { name: "Light direction" });
  fireEvent.pointerDown(dial, { button: 0, clientX: 100, clientY: 180 });
  config = store.get(lampConfigAtom);
  expect(config.nocturneAngleDeg).toBe(90);
  expect(config.nocturneElevationPx).toBe(
    DEFAULT_LAMP_CONFIG.nocturneElevationPx + 6
  );
  fireEvent.keyDown(dial, { key: "ArrowRight" });
  expect(store.get(lampConfigAtom).nocturneAngleDeg).toBe(95);

  const reset = resetButton();
  if (!reset) {
    throw new Error("No visible Reset");
  }
  fireEvent.click(reset);
  expect(store.get(lampConfigAtom)).toEqual(DEFAULT_LAMP_CONFIG);
});

it("picks one shading pass, toggles overlays and resets both", () => {
  const store = renderPanel("lamp");
  fireEvent.click(screen.getByRole("radio", { name: "Render" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Normals" }));
  expect(store.get(renderPassAtom)).toBe("normals");

  // Passes are exclusive: the next replaces it, and the active one stays.
  fireEvent.click(screen.getByRole("checkbox", { name: "Clay" }));
  expect(store.get(renderPassAtom)).toBe("clay");
  fireEvent.click(screen.getByRole("checkbox", { name: "Clay" }));
  expect(store.get(renderPassAtom)).toBe("clay");
  expect(
    screen.getByRole("checkbox", { name: "Clay" }).getAttribute("aria-checked")
  ).toBe("true");

  // Overlays combine with each other and with the pass.
  fireEvent.click(screen.getByRole("switch", { name: "Shadow proxies" }));
  fireEvent.click(screen.getByRole("switch", { name: "Redraws" }));
  expect(store.get(renderOverlaysAtom)).toEqual({
    proxies: true,
    redraws: true,
    resolution: false,
    rig: false,
  });

  const reset = resetButton();
  if (!reset) {
    throw new Error("No visible Reset");
  }
  fireEvent.click(reset);
  expect(store.get(renderPassAtom)).toBe("final");
  expect(store.get(renderOverlaysAtom)).toEqual(NO_RENDER_OVERLAYS);
});
