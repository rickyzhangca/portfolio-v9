import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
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
  it("renders the playground at the head of the controls, with no reset", () => {
    renderLit("lamp");

    const toolbar = screen.getByRole("toolbar", { name: "Canvas controls" });
    const playground = screen.getByRole("button", { name: "Open playground" });
    expect(toolbar.firstElementChild?.contains(playground)).toBe(true);
    expect(screen.queryByRole("button", { name: "Reset canvas" })).toBeNull();
    // The time machine opens from the toy car on the desk, not from here.
    expect(screen.queryByRole("button", { name: "Time machine" })).toBeNull();
  });

  it("toggles panel open when playground button is clicked", async () => {
    renderLit("lamp");

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);

    expect(await screen.findByText("Studio")).toBeDefined();
  });

  it("closes panel when playground button is clicked again", async () => {
    renderLit("lamp");

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);

    expect(await screen.findByText("Studio")).toBeDefined();
    expect(playgroundButton.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(playgroundButton);

    // The panel stays mounted while the glass folds back into the button.
    expect(playgroundButton.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(screen.queryByText("Studio")).toBeNull(), {
      timeout: 3000,
    });
  });

  it("closes the panel with Escape and returns focus to its button", async () => {
    renderLit("lamp");

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);
    await screen.findByText("Studio");
    const panel = screen.getByRole("dialog");

    fireEvent.keyDown(panel, { key: "Escape" });

    expect(playgroundButton.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(playgroundButton);
  });

  it("hides the playground while the lamp is off", () => {
    // The playground tunes the lamp; without it there is nothing to tune.
    renderLit("off");

    expect(
      screen.queryByRole("button", { name: "Open playground" })
    ).toBeNull();
  });

  it("hides the color scheme while the lamp is off", () => {
    // Browsers the lamp skips, and GPUs with no adapter, never switch it on.
    renderLit("off");

    expect(
      screen.queryByRole("radiogroup", { name: "Color scheme" })
    ).toBeNull();
  });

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

  it("scrubs between options without selecting them, then chooses from the release position", () => {
    mockSystemScheme(false);
    const store = renderLit("lamp");
    const radios = screen.getAllByRole("radio");
    // Upright 32px options, one under the other.
    for (const [index, radio] of radios.entries()) {
      vi.spyOn(radio, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, index * 32, 32, 32)
      );
    }
    const press = () =>
      fireEvent.pointerDown(screen.getByRole("radio", { name: "Auto" }), {
        button: 0,
        clientY: 16,
        isPrimary: true,
        pointerId: 1,
      });

    press();
    fireEvent.pointerMove(window, { clientY: 80, pointerId: 1 });
    expect(
      screen.getByRole("radio", { checked: true, name: "Auto" })
    ).toBeDefined();
    expect(store.get(colorSchemeAtom)).toBe("auto");
    expect(store.get(lightingModeAtom)).toBe("lamp");

    fireEvent.pointerUp(window, { clientY: 48, pointerId: 1 });
    expect(store.get(colorSchemeAtom)).toBe("light");
    fireEvent.pointerMove(window, { clientY: 80, pointerId: 1 });
    expect(store.get(colorSchemeAtom)).toBe("light");

    // A cancelled press leaves the choice, and the lens, where they were.
    press();
    fireEvent.pointerMove(window, { clientY: 80, pointerId: 1 });
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(store.get(colorSchemeAtom)).toBe("light");
    expect(
      screen.getByRole("radio", { checked: true, name: "Light" })
    ).toBeDefined();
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
