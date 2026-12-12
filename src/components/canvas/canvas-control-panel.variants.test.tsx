import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  paperPlaneVariantAtom,
  playgroundTabAtom,
  renderPassAtom,
} from "@/context/atoms";
import { renderPanel, resetButton } from "./canvas-control-panel-test-helpers";

// happy-dom never upgrades NumberFlow's custom element, which React then
// calls into; the digits' motion is the browser's to check.
vi.mock("@number-flow/react", () => ({
  default: ({ suffix, value }: { suffix?: string; value: number }) => (
    <span>
      {value}
      {suffix}
    </span>
  ),
}));

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 200, 200)
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("switches paper airplane variants in the Variants tab and resets to Arrowhead", () => {
  const store = renderPanel("lamp");
  expect(store.get(paperPlaneVariantAtom)).toBe("arrowhead");

  fireEvent.click(screen.getByRole("radio", { name: "Variants" }));
  expect(store.get(playgroundTabAtom)).toBe("variants");

  const arrowhead = screen.getByRole("checkbox", { name: "Arrowhead" });
  const basicDart = screen.getByRole("checkbox", { name: "Basic dart" });
  expect(arrowhead.getAttribute("aria-checked")).toBe("true");
  expect(basicDart.getAttribute("aria-checked")).toBe("false");

  // Exclusive selection: clicking Basic dart switches, unchecking it is refused.
  fireEvent.click(basicDart);
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");
  fireEvent.click(screen.getByRole("checkbox", { name: "Basic dart" }));
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");

  const reset = resetButton();
  if (!reset) {
    throw new Error("No visible Reset");
  }
  fireEvent.click(reset);
  expect(store.get(paperPlaneVariantAtom)).toBe("arrowhead");
});

it("selects checkbox options through their labels in both panels", () => {
  const store = renderPanel("lamp");
  fireEvent.click(screen.getByRole("radio", { name: "Render" }));
  const clayLabel = screen.getByText("Clay").closest("label");
  if (!clayLabel) {
    throw new Error("No Clay label");
  }
  fireEvent.click(clayLabel);
  expect(store.get(renderPassAtom)).toBe("clay");
  fireEvent.click(clayLabel);
  expect(store.get(renderPassAtom)).toBe("clay");

  fireEvent.click(screen.getByRole("radio", { name: "Variants" }));
  const dartLabel = screen.getByText("Basic dart").closest("label");
  if (!dartLabel) {
    throw new Error("No Basic dart label");
  }
  fireEvent.click(dartLabel);
  expect(store.get(paperPlaneVariantAtom)).toBe("basic-dart");
});
