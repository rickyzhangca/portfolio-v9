import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resumeData } from "@/cards/resume/resume-data";
import { AboutModal } from "@/components/about/about-modal";
import { ResumeModal } from "@/components/resume/resume-modal";
import {
  dialogName,
  mockLayout,
  renderOpenModal,
} from "./modal-accessibility-helpers";

describe("modal accessibility", () => {
  beforeEach(mockLayout);

  afterEach(() => vi.restoreAllMocks());

  it.each(["About", "Resume"] as const)(
    "names and initially focuses the %s dialog, then restores focus",
    async (name) => {
      const opener = document.createElement("div");
      opener.setAttribute("role", "button");
      opener.tabIndex = 0;
      opener.textContent = "Open dialog";
      document.body.append(opener);
      opener.focus();

      const onClose = vi.fn();
      const view = render(
        <>
          <button data-testid="background" type="button">
            Background
          </button>
          {renderOpenModal(name, onClose)}
        </>
      );

      const dialog = await screen.findByRole("dialog", {
        name: dialogName(name),
      });
      const viewport = dialog.querySelector("[data-reader-viewport]");
      const background = screen.getByTestId("background");
      await waitFor(() => expect(document.activeElement).toBe(viewport));
      expect(screen.queryByRole("button", { name: "Background" })).toBeNull();
      if (name === "Resume") {
        expect(
          screen.getByText("Senior Design Engineer, Design System")
        ).toBeTruthy();
        expect(screen.getByText("Design")).toBeTruthy();
        expect(screen.getByText("Dev tools")).toBeTruthy();
      }

      view.rerender(
        <>
          <button data-testid="background" type="button">
            Background
          </button>
          {name === "About" ? (
            <AboutModal isOpen={false} onClose={onClose} />
          ) : (
            <ResumeModal data={resumeData} isOpen={false} onClose={onClose} />
          )}
        </>
      );
      expect(dialog.isConnected).toBe(true);
      expect(dialog.hasAttribute("inert")).toBe(true);
      expect(screen.getByRole("button", { name: "Background" })).toBe(
        background
      );

      await waitFor(
        () => {
          expect(document.activeElement).toBe(opener);
          expect(screen.getByRole("button", { name: "Background" })).toBe(
            background
          );
        },
        { timeout: 3000 }
      );
      opener.remove();
    }
  );

  it.each(["About", "Resume"] as const)(
    "closes the open %s modal from its toolbar and backdrop only",
    (name) => {
      const onClose = vi.fn();
      render(renderOpenModal(name, onClose));

      const dialog = screen.getByRole("dialog", {
        name: dialogName(name),
      });
      const closeButton = screen.getByRole("button", {
        name: "Close reader",
      });
      fireEvent.click(closeButton);
      expect(onClose).toHaveBeenCalledTimes(1);

      onClose.mockClear();
      const sheet = dialog.querySelector("article");
      if (!sheet) {
        throw new TypeError("Expected the modal sheet");
      }
      fireEvent.click(sheet);
      expect(onClose).not.toHaveBeenCalled();

      const backdrop = dialog.querySelector("[data-reader-viewport]");
      if (!backdrop) {
        throw new TypeError("Expected the modal backdrop");
      }
      vi.spyOn(backdrop, "clientWidth", "get").mockReturnValue(1000);
      fireEvent.pointerDown(backdrop, { button: 0, clientX: 10 });
      fireEvent.pointerUp(backdrop, { clientX: 10 });
      fireEvent.click(backdrop, { clientX: 10 });
      expect(onClose).toHaveBeenCalledTimes(1);
    }
  );
});
