import { afterEach, describe, expect, it, vi } from "vitest";
import { sweepPlayground } from "./playground-sweep";

describe("sweepPlayground", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("just changes when the playground is closed", () => {
    const change = vi.fn();
    sweepPlayground(change);
    expect(change).toHaveBeenCalledOnce();
    expect(document.querySelector(".playground-wave")).toBeNull();
  });

  it("just changes where WebGL2 is missing", () => {
    document.body.innerHTML =
      '<div class="playground-popover"><div data-glass-list></div></div>';
    const change = vi.fn();
    sweepPlayground(change);
    expect(change).toHaveBeenCalledOnce();
    expect(document.querySelector(".playground-wave")).toBeNull();
    const list = document.querySelector<HTMLElement>("[data-glass-list]");
    expect(list?.style.opacity).toBe("");
  });

  it("lets a second change through at once", () => {
    document.body.innerHTML =
      '<div class="playground-popover"><div data-glass-list></div></div>';
    const first = vi.fn();
    const second = vi.fn();
    sweepPlayground(first);
    sweepPlayground(second);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });
});
