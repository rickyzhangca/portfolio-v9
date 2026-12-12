import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasSessionContext } from "@/context/canvas-session";
import { PaperCardProjection } from "./paper-card-projection";
import { props, reducedMotion } from "./paper-card-projection-test-helpers";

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
  it("preserves the card bounds and uniformly centers its unchanged preview", () => {
    render(
      <PaperCardProjection {...props}>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const frame = screen
      .getByText("Preview body")
      .closest<HTMLElement>("[data-paper-frame]");
    const surface = frame?.querySelector<HTMLElement>("[data-paper-surface]");
    const content = frame?.querySelector<HTMLElement>("[data-paper-content]");
    expect(frame?.classList.contains("overflow-hidden")).toBe(false);
    expect(frame?.style).toMatchObject({ height: "360px", width: "240px" });
    expect(surface?.classList.contains("pointer-events-none")).toBe(true);
    expect(surface?.className).toContain(
      "drop-shadow-[0_16px_16px_rgba(0,0,0,0.12)]"
    );
    expect(surface?.className).toContain(
      "group-hover:drop-shadow-[0_12px_24px_rgba(0,0,0,0.24)]"
    );
    render(
      <PaperCardProjection {...props} shadow="soft">
        <p>Tucked preview</p>
      </PaperCardProjection>
    );
    expect(
      screen
        .getByText("Tucked preview")
        .closest("[data-paper-frame]")
        ?.querySelector("[data-paper-surface]")?.className
    ).toContain("drop-shadow-[0_6px_10px_rgba(0,0,0,0.06)]");
    expect(content?.classList.contains("pointer-events-none")).toBe(true);
    expect(surface?.style).toMatchObject({
      borderRadius: "3px",
      height: "360px",
      width: "240px",
    });
    expect(content?.style).toMatchObject({
      height: "312px",
      left: "16px",
      top: "24px",
      width: "208px",
    });
    const preview = content?.querySelector<HTMLElement>("[data-paper-preview]");
    expect(preview?.style.opacity).toBe("");
    expect(preview?.style).toMatchObject({
      height: "360px",
      transform: `scale(${208 / 240})`,
      transformOrigin: "top left",
      width: "240px",
    });
    expect(surface?.getAttribute("data-layout-id")).toBe(props.layoutId);
    expect(content?.getAttribute("data-layout-id")).toBe(
      `${props.layoutId}:content`
    );
    expect(surface?.parentElement).toBe(content?.parentElement);
  });

  it("disables both shared projections for reduced motion without losing the inset", () => {
    reducedMotion.mockReturnValue(true);
    render(
      <PaperCardProjection {...props}>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const frame = screen
      .getByText("Preview body")
      .closest<HTMLElement>("[data-paper-frame]");
    const surface = frame?.querySelector<HTMLElement>("[data-paper-surface]");
    const content = frame?.querySelector<HTMLElement>("[data-paper-content]");
    expect(surface?.getAttribute("data-layout-id")).toBeNull();
    expect(content?.getAttribute("data-layout-id")).toBeNull();
    expect(content?.style).toMatchObject({ left: "16px", top: "24px" });
  });

  it("leaves the open card's preview to Motion's crossfade", () => {
    render(
      <CanvasSessionContext.Provider
        value={{
          articleOpen: true,
          articleSource: { cardId: "essay", itemId: "writing" },
          canvasVisible: true,
          hasCanvas: true,
        }}
      >
        <PaperCardProjection {...props}>
          <p>Preview body</p>
        </PaperCardProjection>
      </CanvasSessionContext.Provider>
    );
    // The reader's paper covers it until the shared crossfade, and fading it
    // as well dimmed the text mid-flight.
    const preview = screen.getByText("Preview body").parentElement;
    expect(preview?.hasAttribute("data-paper-preview")).toBe(true);
    expect(preview?.style.opacity).toBe("");
  });

  it("moves the shared content box to a given preview top", () => {
    render(
      <PaperCardProjection {...props} previewTop={0}>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const content = screen
      .getByText("Preview body")
      .closest<HTMLElement>("[data-paper-content]");
    const scale = 208 / 240;
    expect(content?.style).toMatchObject({
      height: "312px",
      top: "0px",
      width: "208px",
    });
    // The visible preview still ends at the card's inset.
    expect(
      Number.parseFloat(
        content?.querySelector<HTMLElement>("[data-paper-preview]")?.style
          .height ?? ""
      )
    ).toBeCloseTo(336 / scale);
  });

  it("bleeds the page past the card's sides with a negative inset, clipped to the card's height", () => {
    render(
      <PaperCardProjection {...props} inset={-12}>
        <p>Preview body</p>
      </PaperCardProjection>
    );
    const content = screen
      .getByText("Preview body")
      .closest<HTMLElement>("[data-paper-content]");
    // Uniformly scaled by 384 / 360: wider than the card, centred on it.
    expect(content?.style).toMatchObject({
      height: "384px",
      left: "-8px",
      top: "-12px",
      width: "256px",
    });
    const preview = content?.querySelector<HTMLElement>("[data-paper-preview]");
    // The preview stops 10px above the card's bottom, fading out.
    expect(Number.parseFloat(preview?.style.height ?? "")).toBeCloseTo(
      (360 - 10 + 12) / (256 / 240)
    );
    expect(preview?.style.overflow).toBe("hidden");
    expect(preview?.style.maskImage).toContain("transparent");
  });
});
