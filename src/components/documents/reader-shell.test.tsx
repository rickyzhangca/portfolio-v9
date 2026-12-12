import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReaderShell } from "./reader-shell";

afterEach(cleanup);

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
});
