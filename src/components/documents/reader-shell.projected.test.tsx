import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useCallback, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReaderShell } from "./reader-shell";

afterEach(cleanup);

function ClosingProjectedReader() {
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  return (
    <ReaderShell
      clipDuringLayout
      contentLayoutId="document:writing:essay:content"
      isOpen={open}
      layoutId="document:writing:essay"
      onClose={close}
      paperAspectRatio={2 / 3}
      title="Projected essay"
    >
      <article>Long article body</article>
    </ReaderShell>
  );
}
describe("reader shell", () => {
  it("gives article content its own proportional projection plane", async () => {
    render(
      <ReaderShell
        clipDuringLayout
        contentLayoutId="document:writing:essay:content"
        isOpen
        layoutId="document:writing:essay"
        onClose={vi.fn()}
        paperAspectRatio={2 / 3}
        title="An essay"
      >
        <article>Long article body</article>
      </ReaderShell>
    );
    const dialog = await screen.findByRole("dialog", { name: "An essay" });
    const backdrop = dialog.querySelector("[data-reader-backdrop]");
    const surface = dialog.querySelector<HTMLElement>("[data-paper-surface]");
    const content = dialog.querySelector<HTMLElement>("[data-paper-content]");
    expect(backdrop?.classList.contains("bg-white")).toBe(true);
    expect(backdrop?.classList.contains("dark:bg-[#161616]")).toBe(true);
    expect(dialog.classList.contains("bg-white")).toBe(false);
    expect(surface?.classList.contains("dark:bg-[#161616]")).toBe(true);
    expect(
      surface?.classList.contains("dark:shadow-[0_24px_80px_rgba(0,0,0,0.65)]")
    ).toBe(false);
    expect(surface?.style.aspectRatio).toBe(`${2 / 3} / 1`);
    expect(surface?.style.borderRadius).toBe("3px");
    expect(content?.style.aspectRatio).toBe(`${2 / 3} / 1`);
    expect(content?.contains(screen.getByText("Long article body"))).toBe(true);
    expect(surface?.parentElement).toBe(content?.parentElement);
    expect(content?.style.overflow).not.toBe("hidden");
    expect(content?.classList.contains("overflow-hidden")).toBe(false);
  });

  it("clips projected content and eases a scrolled page back to the top on close", async () => {
    render(<ClosingProjectedReader />);
    const dialog = await screen.findByRole("dialog", {
      name: "Projected essay",
    });
    const viewport = dialog.querySelector<HTMLElement>(
      "[data-reader-viewport]"
    );
    expect(
      dialog
        .querySelector("[data-paper-content]")
        ?.classList.contains("overflow-hidden")
    ).toBe(false);
    if (!viewport) {
      throw new Error("Reader viewport is missing");
    }
    let scrollTop = 240;
    Object.defineProperty(viewport, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    expect(scrollTop).toBe(0);
    expect(dialog.isConnected).toBe(true);
    expect(
      dialog.querySelector<HTMLElement>("[data-reader-document]")?.style
        .transform
    ).toBe("translateY(-240px)");
    expect(
      dialog
        .querySelector("[data-paper-content]")
        ?.classList.contains("overflow-hidden")
    ).toBe(true);
    // The card shows the top of the page: scrolled text fades rather than
    // crossing the card's text on its way down.
    const documentElement = dialog.querySelector<HTMLElement>(
      "[data-reader-document]"
    );
    await waitFor(() =>
      expect(Number(documentElement?.style.opacity || 1)).toBeLessThan(1)
    );
  });

  it("fades only the backdrop of a projected reader, never its paper", async () => {
    render(<ClosingProjectedReader />);
    const dialog = await screen.findByRole("dialog", {
      name: "Projected essay",
    });
    expect(dialog.style.opacity).toBe("");
    const backdrop = dialog.querySelector<HTMLElement>(
      "[data-reader-backdrop]"
    );
    // Motion animates the backdrop in from transparent; it ends opaque.
    await waitFor(() => expect(backdrop?.style.opacity).toBe("1"));
    expect(dialog.style.opacity).toBe("");
  });
});
