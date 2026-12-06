import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SwagBagContext } from "./swag-bag-context";
import { SwagCoverCard } from "./swag-cover-card";

// Every third sticker has no words on it, so it may show in the window.
const swags = Array.from({ length: 12 }, (_, index) => ({
  isTextFree: index % 3 === 0,
  label: `Swag ${index}`,
  src: `/swag-${index}.webp`,
}));

describe("SwagCoverCard", () => {
  it("prints the title and shows the plain bag until the lit one draws", () => {
    const { container } = render(
      <SwagBagContext.Provider
        value={{ backCanvas: null, isExpanded: false, isPeeking: false, swags }}
      >
        <SwagCoverCard content={{ content: "My swag collection" }} />
      </SwagBagContext.Provider>
    );

    expect(screen.getAllByText("My swag collection").length).toBeGreaterThan(0);
    const bag = container.querySelector("[data-swag-bag]");
    expect(bag?.getAttribute("data-swag-bag")).toBe("pending");
    // The window of the plain bag shows the pile: each whitelisted picture
    // once, and nothing else.
    const images = [...container.querySelectorAll("img")].map(
      (image) => image.getAttribute("src") ?? ""
    );
    const allowed = swags
      .filter((swag) => swag.isTextFree)
      .map((swag) => swag.src);
    expect([...images].sort()).toEqual([...allowed].sort());
    expect(container.querySelector("canvas")?.className).toContain("opacity-0");
  });

  it("casts a lamp shadow only while the lamp is on", () => {
    const { container } = render(
      <SwagCoverCard content={{ content: "My swag collection" }} />
    );
    const bag = container.querySelector("[data-swag-bag]");
    expect(bag?.hasAttribute("data-lamp-shadow")).toBe(false);
  });
});
