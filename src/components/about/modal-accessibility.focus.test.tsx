import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dialogName,
  mockLayout,
  ModalPair,
  PortalDialog,
} from "./modal-accessibility-helpers";

describe("modal accessibility", () => {
  beforeEach(mockLayout);

  afterEach(() => vi.restoreAllMocks());

  it("contains Tab focus and lets Escape close only the topmost dialog", async () => {
    render(<ModalPair />);

    const resumeDialog = screen.getByRole("dialog", {
      name: dialogName("Resume"),
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        resumeDialog.querySelector("[data-reader-viewport]")
      )
    );
    const focusableElements = resumeDialog.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled])"
    );
    const [firstElement] = focusableElements;
    const lastElement = focusableElements.item(focusableElements.length - 1);

    expect(focusableElements.length).toBeGreaterThan(1);
    const beforeGuard = resumeDialog.previousElementSibling;
    const afterGuard = resumeDialog.nextElementSibling;
    if (!(beforeGuard && afterGuard)) {
      throw new Error("Expected dialog focus guards");
    }
    lastElement?.focus();
    fireEvent.focus(afterGuard);
    await waitFor(() => expect(document.activeElement).toBe(firstElement));

    firstElement?.focus();
    fireEvent.focus(beforeGuard);
    await waitFor(() => expect(document.activeElement).toBe(lastElement));

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(
      () => {
        expect(
          screen.queryByRole("dialog", { name: dialogName("Resume") })
        ).toBeNull();
      },
      { timeout: 3000 }
    );
    expect(
      screen.getByRole("dialog", { name: dialogName("About") })
    ).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(
      () => {
        expect(
          screen.queryByRole("dialog", { name: dialogName("About") })
        ).toBeNull();
      },
      { timeout: 3000 }
    );
  });

  it("inerts app and portal siblings and restores their prior state", () => {
    const appRoot = document.createElement("div");
    const portalRoot = document.createElement("div");
    const otherPortalRoot = document.createElement("div");
    portalRoot.id = "modal-portal-root";
    appRoot.setAttribute("inert", "");
    document.body.append(appRoot, portalRoot, otherPortalRoot);

    const view = render(<PortalDialog />, { container: appRoot });

    expect(appRoot.hasAttribute("inert")).toBe(true);
    expect(otherPortalRoot.hasAttribute("inert")).toBe(true);
    expect(portalRoot.hasAttribute("inert")).toBe(false);

    view.unmount();
    expect(appRoot.hasAttribute("inert")).toBe(true);
    expect(otherPortalRoot.hasAttribute("inert")).toBe(false);

    appRoot.remove();
    portalRoot.remove();
    otherPortalRoot.remove();
  });
});
