import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { COLOR_SCHEME_STORAGE_KEY } from "@/lib/color-scheme";
import type { LightingMode } from "@/lib/lamp-config";

const devHost = vi.hoisted(() => ({ isLocal: false }));
vi.mock("@/lib/dev-host", () => ({
  isLocalDevHost: () => devHost.isLocal,
}));

vi.mock("./canvas-control-panel", () => ({
  CanvasControlPanel: () => <div>Studio</div>,
}));

import { CanvasControls } from "./canvas-controls";

const renderLit = (mode: LightingMode) => {
  const store = createStore();
  store.set(lightingModeAtom, mode);
  render(
    <Provider store={store}>
      <CanvasControls />
    </Provider>
  );
  return store;
};

/** Stands in for the system's light or dark preference. */
const mockSystemScheme = (isDark: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        addEventListener: vi.fn(),
        matches: isDark && query.includes("dark"),
        media: query,
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList
  );

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  devHost.isLocal = false;
  Reflect.deleteProperty(navigator, "gpu");
});

/** A local dev host whose browser exposes WebGPU. */
const asLocalWebGpu = () => {
  devHost.isLocal = true;
  Object.defineProperty(navigator, "gpu", { configurable: true, value: {} });
};

describe("CanvasControls", () => {
  it("offers auto, light and dark as upright tabs, auto first", () => {
    renderLit("lamp");
    const group = screen.getByRole("radiogroup", { name: "Color scheme" });
    const options = [...group.querySelectorAll("[role=radio]")].map((element) =>
      element.getAttribute("aria-label")
    );

    expect(options).toEqual(["Auto", "Light", "Dark"]);
    expect(screen.getByRole("radio", { name: "Auto" }).textContent).toBe("A");
    expect(
      screen.getByRole("radio", { checked: true, name: "Auto" })
    ).toBeDefined();
  });

  it("switches the lamp between day and night and remembers the choice", () => {
    mockSystemScheme(false);
    const store = renderLit("lamp");

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(store.get(lightingModeAtom)).toBe("nocturne");
    expect(store.get(colorSchemeAtom)).toBe("dark");
    expect(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('"dark"');

    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(store.get(lightingModeAtom)).toBe("lamp");
  });

  it("follows the system in auto", () => {
    mockSystemScheme(true);
    const store = renderLit("lamp");
    act(() => store.set(colorSchemeAtom, "light"));

    fireEvent.click(screen.getByRole("radio", { name: "Auto" }));
    expect(store.get(lightingModeAtom)).toBe("nocturne");
  });

  describe("lamp debug toggle", () => {
    const toggleName = "Lamp mode (localhost only)";

    it("is absent on deployed hosts", () => {
      Object.defineProperty(navigator, "gpu", {
        configurable: true,
        value: {},
      });
      renderLit("lamp");
      expect(screen.queryByRole("button", { name: toggleName })).toBeNull();
    });

    it("is absent without WebGPU, even locally", () => {
      devHost.isLocal = true;
      renderLit("off");
      expect(screen.queryByRole("button", { name: toggleName })).toBeNull();
    });

    it("switches the lamp off and back on in the chosen scheme", () => {
      asLocalWebGpu();
      localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, JSON.stringify("dark"));
      const store = renderLit("nocturne");
      const toggle = screen.getByRole("button", { name: toggleName });
      expect(toggle.getAttribute("aria-pressed")).toBe("true");
      // It sits at the foot of the column, under the lamp's own controls.
      expect(
        screen.getByRole("toolbar", { name: "Canvas controls" })
          .lastElementChild
      ).toBe(toggle);

      fireEvent.click(toggle);
      expect(store.get(lightingModeAtom)).toBe("off");
      expect(toggle.getAttribute("aria-pressed")).toBe("false");
      // Without the lamp there is no dark desk, so the scheme tabs go.
      expect(
        screen.queryByRole("radiogroup", { name: "Color scheme" })
      ).toBeNull();

      fireEvent.click(toggle);
      expect(store.get(lightingModeAtom)).toBe("nocturne");
    });
  });
});
