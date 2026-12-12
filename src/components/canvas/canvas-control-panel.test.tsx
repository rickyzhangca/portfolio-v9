import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  GlassPopover,
  GlassPopoverContent,
} from "@/components/liquid-glass/glass-popover";
import {
  lampConfigAtom,
  lightingModeAtom,
  paperPlaneVariantAtom,
  playgroundTabAtom,
  renderOverlaysAtom,
  renderPassAtom,
} from "@/context/atoms";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import { NO_RENDER_OVERLAYS } from "@/lib/render-pass";
import { CanvasControlPanel } from "./canvas-control-panel";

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

/** The panel lives in the playground popover, which its close button needs. */
const InPopover = ({ children }: { children: ReactNode }) => (
  <GlassPopover open>
    <GlassPopoverContent aria-label="Playground">
      {children}
    </GlassPopoverContent>
  </GlassPopover>
);

const renderPanel = (mode: "lamp" | "nocturne") => {
  const store = createStore();
  store.set(lightingModeAtom, mode);
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  return store;
};

const RESET_NAME = /^Reset /u;

/** The visible tab's Reset; the hidden tab's sits inert beside it. */
const resetButton = () =>
  screen
    .getAllByRole("button", { name: RESET_NAME })
    .find((button) => !button.closest("[inert]"));

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 200, 200)
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("switches between the Lighting, Render and Variants tabs, with no presets", () => {
  renderPanel("lamp");
  const tabs = screen
    .getAllByRole("radio")
    .filter((tab) => !tab.closest("[inert]"))
    .map((tab) => tab.textContent);
  expect(tabs).toEqual(["Lighting", "Render", "Variants"]);
  expect(screen.queryByRole("radio", { name: "Golden hour" })).toBeNull();
  expect(screen.queryByRole("radio", { name: "Orbit" })).toBeNull();
  expect(screen.queryByRole("slider", { name: "Lamp position" })).toBeNull();
});

it("keeps the selected tab when the panel remounts in the same session", () => {
  const store = createStore();
  store.set(lightingModeAtom, "lamp");
  const panel = (isMounted: boolean) => (
    <Provider store={store}>
      <InPopover>{isMounted ? <CanvasControlPanel /> : null}</InPopover>
    </Provider>
  );
  const { rerender } = render(panel(true));
  expect(
    screen.getByRole("radio", { checked: true, name: "Lighting" })
  ).toBeDefined();
  fireEvent.click(screen.getByRole("radio", { name: "Render" }));

  rerender(panel(false));
  expect(screen.queryByRole("radio", { name: "Render" })).toBeNull();
  act(() => store.set(lightingModeAtom, "nocturne"));
  rerender(panel(true));
  expect(
    screen.getByRole("radio", { checked: true, name: "Render" })
  ).toBeDefined();
  expect(screen.getByRole("checkbox", { name: "Normals" })).toBeDefined();
  expect(screen.queryByRole("slider", { name: "Height" })).toBeNull();

  fireEvent.click(screen.getByRole("radio", { name: "Lighting" }));
  rerender(panel(false));
  rerender(panel(true));
  expect(
    screen.getByRole("radio", { checked: true, name: "Lighting" })
  ).toBeDefined();
  expect(screen.getByRole("slider", { name: "Height" })).toBeDefined();
});

it("tunes the daytime lamp through its sliders and resets it", async () => {
  const store = renderPanel("lamp");
  for (const label of [
    "Height",
    "Pool size",
    "Colour temperature",
    "Room dim",
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: each slider is looked up after the previous change settles
    fireEvent.keyDown(await screen.findByRole("slider", { name: label }), {
      key: "ArrowRight",
    });
  }
  const config = store.get(lampConfigAtom);
  expect(config.heightPx).toBe(DEFAULT_LAMP_CONFIG.heightPx + 20);
  expect(config.poolRadiusPx).toBe(DEFAULT_LAMP_CONFIG.poolRadiusPx + 50);
  expect(config.kelvin).toBe(DEFAULT_LAMP_CONFIG.kelvin + 100);
  expect(config.roomDim).toBeCloseTo(DEFAULT_LAMP_CONFIG.roomDim + 0.1);

  const reset = resetButton();
  if (!reset) {
    throw new Error("No visible Reset");
  }
  fireEvent.click(reset);
  expect(store.get(lampConfigAtom)).toEqual(DEFAULT_LAMP_CONFIG);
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

it("switches paper airplane variants in the Variants tab and resets to Arrowhead", () => {
  const store = renderPanel("lamp");
  expect(store.get(paperPlaneVariantAtom)).toBe("arrowhead");

  fireEvent.click(screen.getByRole("radio", { name: "Variants" }));
  expect(store.get(playgroundTabAtom)).toBe("variants");

  const arrowhead = screen.getByRole("checkbox", { name: "Arrowhead" });
  const basicDart = screen.getByRole("checkbox", { name: "Basic dart" });
  expect(arrowhead.getAttribute("aria-checked")).toBe("true");
  expect(basicDart.getAttribute("aria-checked")).toBe("false");

  // Exclusive selection: clicking Basic dart switches, unchecking it is refused.
  fireEvent.click(basicDart);
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");
  fireEvent.click(screen.getByRole("checkbox", { name: "Basic dart" }));
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");

  const reset = resetButton();
  if (!reset) {
    throw new Error("No visible Reset");
  }
  fireEvent.click(reset);
  expect(store.get(paperPlaneVariantAtom)).toBe("arrowhead");
});

it("selects checkbox options through their labels in both panels", () => {
  const store = renderPanel("lamp");
  fireEvent.click(screen.getByRole("radio", { name: "Render" }));
  const clayLabel = screen.getByText("Clay").closest("label");
  if (!clayLabel) {
    throw new Error("No Clay label");
  }
  fireEvent.click(clayLabel);
  expect(store.get(renderPassAtom)).toBe("clay");
  fireEvent.click(clayLabel);
  expect(store.get(renderPassAtom)).toBe("clay");

  fireEvent.click(screen.getByRole("radio", { name: "Variants" }));
  const dartLabel = screen.getByText("Basic dart").closest("label");
  if (!dartLabel) {
    throw new Error("No Basic dart label");
  }
  fireEvent.click(dartLabel);
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");
});
