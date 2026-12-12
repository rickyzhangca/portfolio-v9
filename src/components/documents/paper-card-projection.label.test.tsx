import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaperCardProjection } from "./paper-card-projection";
import {
  frameLoop,
  paperLayout,
  props,
  reducedMotion,
} from "./paper-card-projection-test-helpers";

vi.mock("framer-motion", async () => {
  const { createFramerMotionMock } = await import(
    "./paper-card-projection-test-helpers"
  );
  return createFramerMotionMock();
});

afterEach(() => {
  cleanup();
  reducedMotion.mockReturnValue(false);
});

describe("paper card projection", () => {
  it("pins a document label to the top left and starts the paper beneath it", () => {
    render(
      <PaperCardProjection {...props} label="Resume">
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const label = screen.getByText("Resume");
    // Class order is the linter's business; the set is what matters.
    expect([...label.classList].sort()).toEqual(
      "mx-2 mt-2 mb-1 w-fit rounded-[2px] bg-background2 px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] uppercase text-foreground1/60"
        .split(" ")
        .sort()
    );
    const frame = label.closest<HTMLElement>("[data-paper-frame]");
    const surface = frame?.querySelector<HTMLElement>("[data-paper-surface]");
    expect(label.closest("[data-paper-surface]")).toBe(surface);
    expect(surface?.getAttribute("data-layout-id")).toBe(props.layoutId);
    const content = frame?.querySelector<HTMLElement>("[data-paper-content]");
    // The box keeps the paper's proportions, so Motion scales it as it does
    // the reader's. Its blank top margin tucks 12px under the 37px label, and
    // the visible preview stops above the card's inset.
    expect(content?.style).toMatchObject({
      height: "312px",
      left: "16px",
      top: "25px",
      width: "208px",
    });
    expect(
      Number.parseFloat(
        content?.querySelector<HTMLElement>("[data-paper-preview]")?.style
          .height ?? ""
      )
    ).toBeCloseTo(311 / (208 / 240));
  });

  it("returns the label at once, held at its own size while the paper scales", () => {
    const { container, rerender } = render(
      <PaperCardProjection {...props} label="About" open>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const label = screen.getByText("About").parentElement;
    expect(label?.style.opacity).toBe("0");
    expect(label?.style.transition).toBe("none");

    rerender(
      <PaperCardProjection {...props} label="About">
        <p>Preview body</p>
      </PaperCardProjection>
    );
    expect(label?.style.opacity).toBe("1");
    expect(label?.style.transition).toBe("opacity 0.16s ease-out");

    const box = (width: number, height: number) =>
      ({ height, width }) as DOMRect;
    const card = container.querySelector<HTMLElement>("[data-paper-frame]");
    const paper = container.querySelector<HTMLElement>("[data-paper-surface]");
    vi.spyOn(card as HTMLElement, "getBoundingClientRect").mockReturnValue(
      box(240, 360)
    );
    vi.spyOn(paper as HTMLElement, "getBoundingClientRect").mockReturnValue(
      box(720, 1080)
    );
    act(() => paperLayout.start?.());
    const correct = frameLoop.postRender.at(-1);
    correct?.();
    expect(label?.style.transform).toBe(`scale(${240 / 720}, ${360 / 1080})`);

    act(() => paperLayout.complete?.());
    expect(frameLoop.cancelled).toContain(correct);
    expect(label?.style.transform).toBe("");
  });

  it("hides the label but not the preview while that document is open", () => {
    render(
      <PaperCardProjection {...props} label="Resume" open>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const preview = screen.getByText("Preview body").parentElement;
    const label = screen.getByText("Resume");
    expect(preview?.style.opacity).toBe("");
    expect(label.parentElement?.style.opacity).toBe("0");
  });

  it("gates layout projection on opening state so unrelated re-renders do not FLIP the paper", () => {
    const { container, rerender } = render(
      <PaperCardProjection {...props}>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const surface = container.querySelector<HTMLElement>(
      "[data-paper-surface]"
    );
    const content = container.querySelector<HTMLElement>(
      "[data-paper-content]"
    );
    expect(surface?.getAttribute("data-layout-dependency")).toBe("false");
    expect(content?.getAttribute("data-layout-dependency")).toBe("false");

    rerender(
      <PaperCardProjection {...props} open>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    expect(surface?.getAttribute("data-layout-dependency")).toBe("true");
    expect(content?.getAttribute("data-layout-dependency")).toBe("true");
  });
});
