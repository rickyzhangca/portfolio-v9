import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  deskLampAtom,
  lampConfigAtom,
  lightingModeAtom,
  repulsionConfigAtom,
} from "@/context/atoms";
import {
  GlassPopover,
  GlassPopoverContent,
} from "@/components/liquid-glass/glass-popover";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import { DEFAULT_REPULSION_CONFIG } from "@/lib/repulsion";
import { CanvasControlPanel } from "./canvas-control-panel";

/** The panel lives in the playground popover, which its close button needs. */
const InPopover = ({ children }: { children: ReactNode }) => (
  <GlassPopover open>
    <GlassPopoverContent aria-label="Playground">
      {children}
    </GlassPopoverContent>
  </GlassPopover>
);

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 200, 20)
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("updates real config atoms through named keyboard sliders and resets them", async () => {
  const store = createStore();
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  fireEvent.click(screen.getByRole("radio", { name: "Repulsion" }));
  fireEvent.keyDown(await screen.findByRole("slider", { name: "Radius" }), {
    key: "ArrowRight",
  });
  fireEvent.keyDown(await screen.findByRole("slider", { name: "Strength" }), {
    key: "ArrowLeft",
  });
  expect(store.get(repulsionConfigAtom).radiusPx).toBe(
    DEFAULT_REPULSION_CONFIG.radiusPx + 100
  );
  expect(store.get(repulsionConfigAtom).strengthPx).toBe(
    DEFAULT_REPULSION_CONFIG.strengthPx - 50
  );
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(store.get(repulsionConfigAtom)).toEqual(DEFAULT_REPULSION_CONFIG);
  expect(screen.queryByRole("radio", { name: "Fan" })).toBeNull();
});

it("shows the Light tab first only under the desk lamp", async () => {
  const store = createStore();
  store.set(deskLampAtom, true);
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  const tabs = screen.getAllByRole("radio").map((tab) => tab.textContent);
  expect(tabs).toEqual(["Light", "Repulsion"]);
  expect(
    screen.getByRole("radio", { checked: true, name: "Light" })
  ).toBeDefined();

  for (const label of ["Height", "Pool size", "Room dim"]) {
    // biome-ignore lint/performance/noAwaitInLoops: each slider is looked up after the previous change settles
    fireEvent.keyDown(await screen.findByRole("slider", { name: label }), {
      key: "ArrowRight",
    });
  }
  const config = store.get(lampConfigAtom);
  // The preview repaints with the new settings: a 950 px pool at its scale.
  const room = screen.getByTestId("light-preview").firstElementChild;
  await waitFor(() =>
    expect((room as HTMLElement).style.background).toContain("circle 114px")
  );
  expect(config.heightPx).toBe(DEFAULT_LAMP_CONFIG.heightPx + 20);
  expect(config.poolRadiusPx).toBe(DEFAULT_LAMP_CONFIG.poolRadiusPx + 50);
  expect(config.roomDim).toBeCloseTo(DEFAULT_LAMP_CONFIG.roomDim + 0.1);

  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(store.get(lampConfigAtom)).toEqual(DEFAULT_LAMP_CONFIG);

  // Both panels stay laid out in one cell, so the popover keeps its height;
  // the hidden one is out of reach.
  const repulsionPanel = screen
    .getByText("Radius", { exact: false })
    .closest("[inert]");
  expect(repulsionPanel?.getAttribute("aria-hidden")).toBe("true");

  act(() => store.set(deskLampAtom, false));
  expect(screen.queryByRole("radio", { name: "Light" })).toBeNull();
  expect(
    screen.getByRole("radio", { checked: true, name: "Repulsion" })
  ).toBeDefined();
});

it("follows the toolbar into Nocturne and updates Nocturne settings", async () => {
  const store = createStore();
  store.set(lightingModeAtom, "lamp");
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  expect(screen.getByRole("slider", { name: "Height" })).toBeDefined();
  // Day and night live in the toolbar; the Light tab follows the mode.
  expect(screen.queryByRole("slider", { name: "Day to night" })).toBeNull();

  act(() => store.set(lightingModeAtom, "nocturne"));
  expect(screen.queryByRole("slider", { name: "Height" })).toBeNull();

  for (const label of ["Light angle", "Grazing height", "Backlight glow"]) {
    // biome-ignore lint/performance/noAwaitInLoops: each slider is looked up after the previous change settles
    fireEvent.keyDown(await screen.findByRole("slider", { name: label }), {
      key: "ArrowRight",
    });
  }

  const config = store.get(lampConfigAtom);
  expect(config.nocturneAngleDeg).toBe(
    DEFAULT_LAMP_CONFIG.nocturneAngleDeg + 5
  );
  expect(config.nocturneElevationPx).toBe(
    DEFAULT_LAMP_CONFIG.nocturneElevationPx + 6
  );
  expect(config.nocturneGlow).toBeCloseTo(
    DEFAULT_LAMP_CONFIG.nocturneGlow + 0.05
  );

  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(store.get(lampConfigAtom)).toEqual(DEFAULT_LAMP_CONFIG);
});
