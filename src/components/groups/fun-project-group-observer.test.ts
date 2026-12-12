import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useObserveFunContent } from "./fun-project-group-observer";

afterEach(() => vi.unstubAllGlobals());

it("disconnects the content observers on collapse and unmount", () => {
  const disconnect = vi.fn();
  const observe = vi.fn();
  class FakeResizeObserver {
    disconnect = disconnect;
    observe = observe;
  }
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  const element = document.createElement("div");
  const elements = { current: new Map([[0, element]]) };
  const onMeasure = vi.fn();
  const { rerender, unmount } = renderHook(
    ({ expanded }) => useObserveFunContent(expanded, elements, onMeasure),
    { initialProps: { expanded: true } }
  );
  expect(observe).toHaveBeenCalledWith(element);
  rerender({ expanded: false });
  expect(disconnect).toHaveBeenCalledTimes(1);
  rerender({ expanded: true });
  unmount();
  expect(disconnect).toHaveBeenCalledTimes(2);
});
