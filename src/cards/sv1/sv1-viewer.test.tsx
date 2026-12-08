import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FunProjectItem } from "@/cards/registry";
import { Sv1Viewer } from "./sv1-viewer";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof import("framer-motion")>()),
  // Every move then takes a few milliseconds.
  useReducedMotion: () => true,
}));

const items: FunProjectItem[] = ["One", "Two", "Three"].map((title) => ({
  film: `${title}-film.webp`,
  image: { height: 200, src: `${title}.webp`, width: 300 },
  link: { count: 18_600, type: "Figma", url: `https://example.com/${title}` },
  logo: `${title}-logo.webp`,
  status: "Active",
  summary: `${title} summary`,
  title,
}));

const renderViewer = (open = true) => {
  const props = {
    getDesk: () => ({ origin: { x: 100, y: 100 }, scale: 1 }),
    initialIndex: 0,
    items,
    onClosed: vi.fn(),
    onRequestClose: vi.fn(),
    onShown: vi.fn(),
    open,
  };
  const view = render(<Sv1Viewer {...props} />);
  return { ...view, props };
};

const seated = () =>
  document.querySelector("[data-sv1-viewer]")?.getAttribute("data-sv1-seated");

const OPEN_IN_FIGMA = /Open in Figma/u;

describe("Sv1Viewer", () => {
  it("seats the pressed slide and describes its project", async () => {
    const { props } = renderViewer();
    expect(props.onShown).toHaveBeenCalled();
    await waitFor(() => expect(seated()).toBe("0"));
    expect(screen.getByRole("heading", { name: "One" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: OPEN_IN_FIGMA }).textContent
    ).toContain("18.6K");
  });

  it("changes slides with the arrow keys, scrolling and the envelopes", async () => {
    renderViewer();
    await waitFor(() => expect(seated()).toBe("0"));
    fireEvent.keyDown(window, { key: "ArrowDown" });
    await waitFor(() => expect(seated()).toBe("1"));
    fireEvent.wheel(document.body, { deltaY: 80 });
    await waitFor(() => expect(seated()).toBe("2"));
    fireEvent.click(screen.getByRole("button", { name: "Insert One" }));
    await waitFor(() => expect(seated()).toBe("0"));
    expect(screen.getByRole("heading", { name: "One" })).toBeTruthy();
  });

  it("ejects into standby", async () => {
    renderViewer();
    await waitFor(() => expect(seated()).toBe("0"));
    fireEvent.click(screen.getByRole("button", { name: "Eject slide" }));
    await waitFor(() => expect(seated()).toBeNull());
    await waitFor(() =>
      expect(
        document
          .querySelector("[data-sv1-screen]")
          ?.getAttribute("data-sv1-power")
      ).toBe("off")
    );
    expect(screen.queryByRole("heading", { name: "One" })).toBeNull();
  });

  it("turns its controls from the keyboard", async () => {
    renderViewer();
    await waitFor(() => expect(seated()).toBe("0"));
    const zoom = screen.getByRole("slider", { name: "Zoom" });
    fireEvent.keyDown(zoom, { key: "End" });
    expect(zoom.getAttribute("aria-valuetext")).toBe("2.6x");
    const focus = screen.getByRole("slider", { name: "Focus" });
    fireEvent.keyDown(focus, { key: "Home" });
    expect(focus.getAttribute("aria-valuenow")).toBe("-1");
    const temperature = screen.getByRole("slider", {
      name: "Colour temperature",
    });
    fireEvent.keyDown(temperature, { key: "Home" });
    expect(temperature.getAttribute("aria-valuetext")).toBe("2900K");
    const brightness = screen.getByRole("slider", { name: "Brightness" });
    fireEvent.keyDown(brightness, { key: "ArrowLeft", shiftKey: true });
    expect(brightness.getAttribute("aria-valuenow")).toBe("72");
    // Arrow keys on a control turn it, not the slides.
    fireEvent.keyDown(brightness, { key: "ArrowDown" });
    expect(seated()).toBe("0");
  });

  it("closes from its button, then lays everything back down", async () => {
    const { props, rerender } = renderViewer();
    await waitFor(() => expect(seated()).toBe("0"));
    fireEvent.click(screen.getByRole("button", { name: "Close slide viewer" }));
    expect(props.onRequestClose).toHaveBeenCalled();
    act(() => {
      rerender(<Sv1Viewer {...props} open={false} />);
    });
    await waitFor(() => expect(props.onClosed).toHaveBeenCalled());
  });
});
