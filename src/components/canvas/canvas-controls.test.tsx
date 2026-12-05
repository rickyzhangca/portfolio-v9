import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { AnalyticsEvents, track } from "@/lib/analytics";

vi.mock("@/lib/analytics", () => ({
  AnalyticsEvents: {
    CANVAS_POSITION_RESET: "canvas_position_reset",
    CANVAS_VIEW_RESET: "canvas_view_reset",
  },
  track: vi.fn(),
}));

vi.mock("./canvas-control-panel", () => ({
  CanvasControlPanel: () => <div>Repulsion</div>,
}));

import { CanvasControls } from "./canvas-controls";

const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const FIREFOX_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0";
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

describe("CanvasControls", () => {
  it("renders the main controls", () => {
    const onReset = vi.fn();
    const onResetPositions = vi.fn();

    render(
      <CanvasControls onReset={onReset} onResetPositions={onResetPositions} />
    );

    expect(
      screen.getByRole("button", { name: "Open playground" })
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Reset canvas" })).toBeDefined();
    // The time machine opens from the toy car on the desk, not from here.
    expect(screen.queryByRole("button", { name: "Time machine" })).toBeNull();
  });

  it("toggles panel open when playground button is clicked", async () => {
    const onReset = vi.fn();
    const onResetPositions = vi.fn();

    render(
      <CanvasControls onReset={onReset} onResetPositions={onResetPositions} />
    );

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);

    expect(await screen.findByText("Repulsion")).toBeDefined();
  });

  it("closes panel when playground button is clicked again", async () => {
    const onReset = vi.fn();
    const onResetPositions = vi.fn();

    render(
      <CanvasControls onReset={onReset} onResetPositions={onResetPositions} />
    );

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);

    expect(await screen.findByText("Repulsion")).toBeDefined();
    expect(playgroundButton.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(playgroundButton);

    // The panel stays mounted while the blob morphs back into the button.
    expect(playgroundButton.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(screen.queryByText("Repulsion")).toBeNull(), {
      timeout: 3000,
    });
  });

  it("closes the panel with Escape and returns focus to its button", async () => {
    render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

    const playgroundButton = screen.getByRole("button", {
      name: "Open playground",
    });
    fireEvent.click(playgroundButton);
    const panel = await screen.findByRole("region", { name: "Playground" });

    fireEvent.keyDown(panel, { key: "Escape" });

    expect(playgroundButton.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(playgroundButton);
  });

  it("tracks reset analytics and calls both reset handlers", () => {
    const onReset = vi.fn();
    const onResetPositions = vi.fn();

    render(
      <CanvasControls onReset={onReset} onResetPositions={onResetPositions} />
    );

    const resetButton = screen.getByRole("button", { name: "Reset canvas" });
    fireEvent.click(resetButton);

    expect(track).toHaveBeenNthCalledWith(
      1,
      AnalyticsEvents.CANVAS_VIEW_RESET,
      {
        zoom_level: 1,
      }
    );
    expect(track).toHaveBeenNthCalledWith(
      2,
      AnalyticsEvents.CANVAS_POSITION_RESET
    );
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onResetPositions).toHaveBeenCalledTimes(1);
  });

  it("disables reset button when requested", () => {
    const onReset = vi.fn();
    const onResetPositions = vi.fn();

    render(
      <CanvasControls
        isResetDisabled
        onReset={onReset}
        onResetPositions={onResetPositions}
      />
    );

    const resetButton = screen.getByRole("button", { name: "Reset canvas" });
    expect(resetButton.getAttribute("disabled")).toBe("");
  });

  it("hides the desk lamp without WebGPU", () => {
    render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

    expect(
      screen.queryByRole("button", { name: "Realistic lighting" })
    ).toBeNull();
  });

  it.each([
    ["Chrome on a phone", ["Chromium", "Google Chrome"], "Android", true],
    [
      "Chrome on an Android tablet",
      ["Chromium", "Google Chrome"],
      "Android",
      false,
    ],
    ["a browser with no Chromium brand", ["Google Chrome"], "macOS", false],
  ])("hides the desk lamp in %s", (_, brands, platform, mobile) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      userAgentData: {
        brands: brands.map((brand) => ({ brand })),
        mobile,
        platform,
      },
    });
    try {
      render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

      expect(
        screen.queryByRole("button", { name: "Realistic lighting" })
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["Firefox on a Mac", FIREFOX_MAC, 0],
    ["Chrome without client hints", CHROME_MAC, 0],
    ["an iPad asking for the desktop site", SAFARI_MAC, 5],
  ])("hides the desk lamp in %s", (_, userAgent, maxTouchPoints) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      maxTouchPoints,
      userAgent,
    });
    try {
      render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

      expect(
        screen.queryByRole("button", { name: "Realistic lighting" })
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the desk lamp in Safari on a Mac", () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      maxTouchPoints: 0,
      userAgent: SAFARI_MAC,
    });
    try {
      render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

      expect(
        screen.getByRole("button", { name: "Realistic lighting" })
      ).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the desk lamp without client hints when forced", () => {
    vi.stubGlobal("navigator", { ...navigator, gpu: {} });
    window.history.replaceState(null, "", "/?lamp=force");
    try {
      render(<CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />);

      expect(
        screen.getByRole("button", { name: "Realistic lighting" })
      ).toBeDefined();
    } finally {
      window.history.replaceState(null, "", "/");
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["Google Chrome", "macOS"],
    ["Microsoft Edge", "Windows"],
    ["Brave", "Linux"],
    ["Not?A_Brand", "Chrome OS"],
  ])("toggles the desk lamp in desktop %s on %s", (brand, platform) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      userAgentData: {
        brands: [{ brand: "Chromium" }, { brand }],
        mobile: false,
        platform,
      },
    });
    try {
      // A store per case: the lamp switched on in one must not carry over.
      render(
        <Provider>
          <CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />
        </Provider>
      );

      const lamp = screen.getByRole("button", { name: "Realistic lighting" });
      expect(lamp.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(lamp);
      expect(lamp.getAttribute("aria-pressed")).toBe("true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("toggles Nocturne backlit mode and switches cleanly with Realistic lighting", () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      userAgentData: {
        brands: [{ brand: "Chromium" }, { brand: "Google Chrome" }],
        mobile: false,
        platform: "macOS",
      },
    });
    try {
      render(
        <Provider>
          <CanvasControls onReset={vi.fn()} onResetPositions={vi.fn()} />
        </Provider>
      );

      const lamp = screen.getByRole("button", { name: "Realistic lighting" });
      const nocturne = screen.getByRole("button", {
        name: "Nocturne backlit mode",
      });
      expect(lamp.getAttribute("aria-pressed")).toBe("false");
      expect(nocturne.getAttribute("aria-pressed")).toBe("false");

      fireEvent.click(nocturne);
      expect(nocturne.getAttribute("aria-pressed")).toBe("true");
      expect(lamp.getAttribute("aria-pressed")).toBe("false");

      // Switching directly to Realistic lighting turns Nocturne off.
      fireEvent.click(lamp);
      expect(lamp.getAttribute("aria-pressed")).toBe("true");
      expect(nocturne.getAttribute("aria-pressed")).toBe("false");

      // Switching back to Nocturne, then clicking Nocturne again turns lighting off.
      fireEvent.click(nocturne);
      expect(nocturne.getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(nocturne);
      expect(nocturne.getAttribute("aria-pressed")).toBe("false");
      expect(lamp.getAttribute("aria-pressed")).toBe("false");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
