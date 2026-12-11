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

function ClosingReader({ onExited }: { onExited: () => void }) {
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  return (
    <ReaderShell
      isOpen={open}
      onClose={close}
      onExitComplete={onExited}
      title="Closing essay"
    >
      <p>Reader content survives until the exit completes.</p>
    </ReaderShell>
  );
}

describe("reader shell", () => {
  it("only dismisses a background click that also started on the background", async () => {
    const close = vi.fn();
    render(
      <ReaderShell isOpen onClose={close} title="An essay">
        <article>Selectable article body</article>
      </ReaderShell>
    );
    const dialog = await screen.findByRole("dialog");
    const viewport = dialog.querySelector<HTMLElement>(
      "[data-reader-viewport]"
    );
    const body = screen.getByText("Selectable article body");
    const background = body.closest("[data-reader-document]")?.parentElement
      ?.parentElement;
    if (!(viewport && background)) {
      throw new Error("Reader background is missing");
    }

    // A native click after dragging between descendants targets their common ancestor.
    fireEvent.pointerDown(body, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(background, { clientX: 99, clientY: 100 });
    fireEvent.click(background, { clientX: 99, clientY: 100 });
    expect(close).not.toHaveBeenCalled();

    fireEvent.pointerDown(background, {
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(body, { clientX: 101, clientY: 100 });
    fireEvent.click(background, { clientX: 101, clientY: 100 });
    // The common-ancestor click must not re-use the previous gesture's press.
    fireEvent.click(background, { clientX: 101, clientY: 100 });
    expect(close).not.toHaveBeenCalled();

    fireEvent.pointerDown(background, {
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(background, { clientX: 101, clientY: 100 });
    fireEvent.click(background, { clientX: 101, clientY: 100 });
    expect(close).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.click(viewport, { clientX: 5, clientY: 5 });
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenLastCalledWith("outside_click");
  });

  it("does not dismiss background drags or canceled presses", async () => {
    const close = vi.fn();
    render(
      <ReaderShell isOpen onClose={close} title="An essay">
        <article>Selectable article body</article>
      </ReaderShell>
    );
    const dialog = await screen.findByRole("dialog");
    const viewport = dialog.querySelector<HTMLElement>(
      "[data-reader-viewport]"
    );
    if (!viewport) {
      throw new Error("Reader viewport is missing");
    }
    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.click(viewport, { clientX: 5, clientY: 50 });
    expect(close).not.toHaveBeenCalled();

    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(viewport, { clientX: 5, clientY: 50 });
    fireEvent.pointerMove(viewport, { clientX: 5, clientY: 5 });
    fireEvent.pointerUp(viewport, { clientX: 5, clientY: 5 });
    fireEvent.click(viewport, { clientX: 5, clientY: 5 });
    expect(close).not.toHaveBeenCalled();

    fireEvent.pointerDown(viewport, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerCancel(viewport);
    fireEvent.click(viewport, { clientX: 5, clientY: 5 });
    expect(close).not.toHaveBeenCalled();
  });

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

  it("releases pointer interception and modal isolation as soon as exit starts", async () => {
    render(
      <>
        <button type="button">Next essay</button>
        <ClosingReader onExited={vi.fn()} />
      </>
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Closing essay",
    });
    expect(screen.queryByRole("button", { name: "Next essay" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    expect(dialog.isConnected).toBe(true);
    expect(dialog.style.pointerEvents).toBe("none");
    expect(dialog.hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("button", { name: "Next essay" })).toBeTruthy();
    expect(dialog.closest("[data-no-collapse]")).not.toBeNull();
  });
  it("retains the dialog through exit and cleans up when the animation finishes", async () => {
    const onExited = vi.fn();
    render(<ClosingReader onExited={onExited} />);
    await screen.findByRole("dialog", { name: "Closing essay" });
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    expect(screen.getByRole("dialog", { name: "Closing essay" })).toBeTruthy();
    expect(onExited).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onExited).toHaveBeenCalledTimes(1);
  });
  it("labels the dialog and reports the close button action", async () => {
    const close = vi.fn();
    render(
      <ReaderShell isOpen onClose={close} title="An essay">
        <p>Article body</p>
      </ReaderShell>
    );
    const dialog = await screen.findByRole("dialog", { name: "An essay" });
    expect(dialog.classList.contains("bg-white")).toBe(true);
    expect(dialog.classList.contains("dark:bg-[#161616]")).toBe(true);
    expect(dialog.querySelector("[data-reader-backdrop]")).toBeNull();
    const surface = dialog.querySelector<HTMLElement>("[data-paper-surface]");
    expect(surface?.classList.contains("dark:bg-[#161616]")).toBe(true);
    expect(
      surface?.classList.contains("dark:shadow-[0_24px_80px_rgba(0,0,0,0.65)]")
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    expect(close).toHaveBeenCalledWith("button");
  });
  it("reports Escape without letting the background canvas handle it", async () => {
    const close = vi.fn();
    const background = vi.fn();
    window.addEventListener("keydown", background);
    render(
      <ReaderShell isOpen onClose={close} title="An essay">
        <p>Article body</p>
      </ReaderShell>
    );
    await screen.findByRole("dialog");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    await waitFor(() => expect(close).toHaveBeenCalledWith("keyboard"));
    expect(background).not.toHaveBeenCalled();
    window.removeEventListener("keydown", background);
  });
});
