import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lampConfigAtom, lightingModeAtom } from "@/context/atoms";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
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
