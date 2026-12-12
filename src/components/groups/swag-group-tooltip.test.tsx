import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SwagGroup } from "./swag-group";
import { Providers, props } from "./swag-group-test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SwagGroup tooltip", () => {
  it("shares one tooltip across stickers on hover, focus, click, and collapse", async () => {
    const actions = props();
    const { rerender } = render(<SwagGroup {...actions} isExpanded={true} />, {
      wrapper: Providers,
    });
    const first = await screen.findByRole("button", { name: "Swag 0" });
    const second = screen.getByRole("button", { name: "Swag 1" });

    expect(
      document.querySelectorAll('[data-slot="tooltip-popup"]')
    ).toHaveLength(0);

    fireEvent.pointerEnter(first, { pointerType: "mouse" });
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 0");
      expect(popups[0].textContent).toContain("Caption 0");
    });

    fireEvent.pointerLeave(first, { pointerType: "mouse" });
    fireEvent.pointerEnter(second, { pointerType: "mouse" });
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 1");
    });

    fireEvent.pointerLeave(second, { pointerType: "mouse" });
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    fireEvent.focus(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );

    fireEvent.click(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    fireEvent.focus(second);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );

    rerender(<SwagGroup {...actions} isExpanded={false} />);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );
  });

  it("toggles the shared tooltip on touch tap and closes on outside tap", async () => {
    render(<SwagGroup {...props()} isExpanded={true} />, {
      wrapper: Providers,
    });
    const first = await screen.findByRole("button", { name: "Swag 0" });
    const second = screen.getByRole("button", { name: "Swag 1" });

    // Tap first sticker: synthetic click after pointerUp must not close it.
    fireEvent.pointerDown(first, { pointerType: "touch" });
    fireEvent.focus(first);
    fireEvent.pointerUp(first, { pointerType: "touch" });
    fireEvent.click(first);
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 0");
    });

    // Tap second sticker: outside pointerdown closes first, pointerUp opens second.
    fireEvent.pointerDown(second, { pointerType: "touch" });
    fireEvent.focus(second);
    fireEvent.pointerUp(second, { pointerType: "touch" });
    fireEvent.click(second);
    await waitFor(() => {
      const popups = document.querySelectorAll('[data-slot="tooltip-popup"]');
      expect(popups).toHaveLength(1);
      expect(popups[0].textContent).toContain("Swag 1");
    });

    // Tap same sticker again: toggles closed.
    fireEvent.pointerDown(second, { pointerType: "touch" });
    fireEvent.pointerUp(second, { pointerType: "touch" });
    fireEvent.click(second);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );

    // Re-open and dismiss with an outside touch tap.
    fireEvent.pointerDown(first, { pointerType: "touch" });
    fireEvent.pointerUp(first, { pointerType: "touch" });
    fireEvent.click(first);
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(1)
    );
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot="tooltip-popup"]')
      ).toHaveLength(0)
    );
  });
});
