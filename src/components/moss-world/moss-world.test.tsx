import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lightingModeAtom } from "@/context/atoms";
import { mossProjects } from "@/scenes/data/moss-projects";

const pauseLampMock = vi.hoisted(() => vi.fn());
const syncPausedLampNowMock = vi.hoisted(() => vi.fn());
const createMossRendererMock = vi.hoisted(() => vi.fn());
const captureDeskSnapshotMock = vi.hoisted(() =>
  vi.fn(() => document.createElement("canvas"))
);

vi.mock("@/components/lighting/desk-lamp", () => ({
  pauseLamp: pauseLampMock,
  syncPausedLampNow: syncPausedLampNowMock,
}));

vi.mock("./moss-renderer", () => ({
  createMossRenderer: createMossRendererMock,
}));

vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: captureDeskSnapshotMock,
}));

import { MossWorld } from "./moss-world";
import {
  mockAnimatedRenderer,
  mockFrameClock,
} from "./moss-world-test-support";

describe("MossWorld", () => {
  beforeEach(() => {
    pauseLampMock.mockReset();
    captureDeskSnapshotMock.mockClear();
    createMossRendererMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens in the desk's night mode and redraws when the scheme changes", async () => {
    const frame = mockFrameClock();
    const { draw, renderer } = mockAnimatedRenderer(createMossRendererMock);
    const store = createStore();
    store.set(lightingModeAtom, "nocturne");
    render(
      <Provider store={store}>
        <MossWorld initialIndex={0} onRequestClose={vi.fn()} />
      </Provider>
    );
    await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
    frame(0);
    expect(draw.mock.lastCall?.[0].night).toBe(true);
    act(() => store.set(lightingModeAtom, "lamp"));
    frame(16);
    expect(draw.mock.lastCall?.[0].night).toBe(false);
    expect(createMossRendererMock).toHaveBeenCalledTimes(1);
  });

  it("links the project title to its destination, shows its year and keeps fallback glass", async () => {
    const onRequestClose = vi.fn();
    const { unmount } = render(
      <MossWorld initialIndex={2} onRequestClose={onRequestClose} />
    );

    const [, , project] = mossProjects;
    expect(screen.getByText(project.title)).not.toBeNull();
    expect(screen.getByText(project.summary)).not.toBeNull();
    expect(screen.getByText(String(project.year))).not.toBeNull();

    const heading = screen.getByRole("heading", {
      level: 2,
      name: project.title,
    });
    const titleLink = within(heading).getByRole("link", {
      name: project.title,
    });
    expect(titleLink.getAttribute("href")).toBe(
      "https://apple-summary-slides.vercel.app/"
    );
    expect(titleLink.getAttribute("target")).toBe("_blank");
    expect(screen.getAllByRole("link")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Octicons Extended" }));
    expect(
      screen
        .getByRole("link", { name: "Octicons Extended" })
        .getAttribute("href")
    ).toBe(
      "https://www.figma.com/community/file/1150065417044869754/octicons-extended"
    );

    await waitFor(() => {
      expect(document.querySelector("[data-moss-fallback]")).not.toBeNull();
    });

    // Fallback mode applies CSS backdrop-filter glass styling on the Close button while details float cardless.
    expect(
      document
        .querySelector("[data-moss-back]")
        ?.classList.contains("moss-hud-fallback")
    ).toBe(true);

    expect(pauseLampMock).toHaveBeenCalledWith(true, "moss-world");
    unmount();
    expect(pauseLampMock).toHaveBeenCalledWith(false, "moss-world");
  });

  it("switches projects via the 9-icon dock, arrow keys, and digit keys", () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={0} onRequestClose={onRequestClose} />);

    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();

    // All 9 mini app icons render in the dock with aria-current on the active project.
    const dockButtons = document.querySelectorAll<HTMLButtonElement>(
      "[data-moss-dock-item]"
    );
    expect(dockButtons.length).toBe(9);
    expect(dockButtons[0]?.getAttribute("aria-current")).toBe("true");
    expect(dockButtons[4]?.getAttribute("aria-current")).toBeNull();

    // Clicking icon 5 ("fig-kiwi-toolbox") switches directly.
    fireEvent.click(
      screen.getByRole("button", { name: mossProjects[4].title })
    );
    expect(screen.getByText(mossProjects[4].title)).not.toBeNull();
    expect(dockButtons[4]?.getAttribute("aria-current")).toBe("true");
    expect(dockButtons[0]?.getAttribute("aria-current")).toBeNull();

    // Jump to project 1, then wrap backward to project 9 via ArrowLeft.
    fireEvent.keyDown(window, { key: "1" });
    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText(mossProjects[8].title)).not.toBeNull();
    expect(dockButtons[8]?.getAttribute("aria-current")).toBe("true");

    // ArrowRight wraps forward from 9 to 1.
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText(mossProjects[0].title)).not.toBeNull();
    expect(dockButtons[0]?.getAttribute("aria-current")).toBe("true");

    // Digit keys jump directly to a project.
    fireEvent.keyDown(window, { key: "8" });
    expect(screen.getByText(mossProjects[7].title)).not.toBeNull();
    expect(dockButtons[7]?.getAttribute("aria-current")).toBe("true");
  });

  it("cycles the fallback screen without rendering a slide tab list", async () => {
    const onRequestClose = vi.fn();
    render(<MossWorld initialIndex={7} onRequestClose={onRequestClose} />);

    await waitFor(() => {
      expect(
        document.querySelector("[data-moss-fallback-screen]")
      ).not.toBeNull();
    });

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(
      screen.getByAltText("Mirror Actual Size — Actual size wrapper")
    ).not.toBeNull();

    const nextSlide = screen.getByRole("button", {
      name: "Next project slide",
    });
    fireEvent.click(nextSlide);
    expect(
      screen.getByAltText("Mirror Actual Size — Default Figma Mirror fit")
    ).not.toBeNull();

    fireEvent.click(nextSlide);
    expect(
      screen.getByAltText("Mirror Actual Size — Actual size wrapper")
    ).not.toBeNull();
  });
});
