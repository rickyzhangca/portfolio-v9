import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lightingModeAtom } from "@/context/atoms";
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

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  devHost.isLocal = false;
  Reflect.deleteProperty(navigator, "gpu");
});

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
});
