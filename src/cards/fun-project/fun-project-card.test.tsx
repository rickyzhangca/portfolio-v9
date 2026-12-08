import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import type { FunProjectCardContent } from "@/cards/registry";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { deskLampAtom } from "@/context/atoms";
import { SV1_THICKNESS } from "@/lib/sv1";
import { FunProjectCard } from "./fun-project-card";

const content: FunProjectCardContent = {
  items: [
    {
      film: "first-film.webp",
      image: { height: 200, src: "first.webp", width: 300 },
      logo: "first-logo.webp",
      status: "Active",
      summary: "First",
      title: "First project",
    },
    {
      film: "second-film.webp",
      image: { height: 200, src: "second.webp", width: 300 },
      link: { type: "GitHub", url: "https://example.com" },
      logo: "second-logo.webp",
      status: "Archived",
      summary: "Second",
      title: "Second project",
    },
  ],
};

const renderCard = (
  props: Parameters<typeof FunProjectCard>[0],
  lamp = false
) => {
  const store = createStore();
  store.set(deskLampAtom, lamp);
  return render(
    <Provider store={store}>
      <FunProjectCard {...props} />
    </Provider>
  );
};

describe("FunProjectCard", () => {
  it("heaps one envelope per project on SV-1, each slide titled", () => {
    const { container } = renderCard({ content, onOpen: vi.fn() });
    expect(container.querySelector("[data-sv1]")).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "View First project" })
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "View Second project" })
    ).toBeTruthy();
    expect(
      [...container.querySelectorAll("[data-slide-title]")].map(
        (title) => title.textContent
      )
    ).toEqual(["First project", "Second project"]);
  });

  it("puts the first project on top of the heap", () => {
    const { container } = renderCard({ content, onOpen: vi.fn() });
    const [first, second] = container.querySelectorAll<HTMLElement>(
      "[data-sv1-envelope]"
    );
    expect(Number(first?.style.zIndex)).toBeGreaterThan(
      Number(second?.style.zIndex)
    );
  });

  it("opens a slide from the keyboard, leaving pointer presses to the canvas", () => {
    const onOpen = vi.fn();
    renderCard({ content, onOpen });
    const second = screen.getByRole("button", { name: "View Second project" });
    fireEvent.click(second, { detail: 1 });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(second, { detail: 0 });
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  it("is a still picture without an open handler", () => {
    renderCard({ content });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("casts lamp shadows from SV-1 and each envelope, unless lifted", () => {
    const { container, unmount } = renderCard({ content }, true);
    expect(
      container.querySelector(`[data-lamp-shadow="${SV1_THICKNESS}"]`)
    ).not.toBeNull();
    expect(
      container.querySelectorAll(`[data-lamp-shadow="${LAMP_LIFT.envelope}"]`)
    ).toHaveLength(2);
    unmount();

    const lifted = renderCard({ content, lifted: true }, true);
    expect(lifted.container.querySelector("[data-lamp-shadow]")).toBeNull();
    expect(
      lifted.container
        .querySelector("[data-sv1-desk]")
        ?.hasAttribute("data-lifted")
    ).toBe(true);
  });
});
