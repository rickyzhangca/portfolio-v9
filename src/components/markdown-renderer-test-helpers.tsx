import { act } from "@testing-library/react";
import { vi } from "vitest";

interface MockIntersectionEntry extends IntersectionObserverEntry {
  isVisible?: boolean;
}

interface MockObserver {
  callback: IntersectionObserverCallback;
  disconnect: ReturnType<typeof vi.fn>;
  observe: ReturnType<typeof vi.fn>;
  options?: IntersectionObserverInit;
}

export const observers: MockObserver[] = [];
const originalIntersectionObserver = globalThis.IntersectionObserver;

class MockIntersectionObserver {
  callback: IntersectionObserverCallback;
  disconnect = vi.fn();
  observe = vi.fn();
  options?: IntersectionObserverInit;

  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.callback = callback;
    this.options = options;
    observers.push(this);
  }
}

export const getVideoElement = (container: HTMLElement): HTMLVideoElement => {
  const video = container.querySelector("video");
  if (!(video instanceof HTMLVideoElement)) {
    throw new TypeError("Expected a rendered HTMLVideoElement");
  }
  return video;
};

export const intersectVideo = (
  video: HTMLVideoElement,
  isIntersecting: boolean,
  isVisible?: boolean
) => {
  const observer = observers.find((candidate) =>
    candidate.observe.mock.calls.some(([target]) => target === video)
  );
  const entry = {
    isIntersecting,
    isVisible,
    target: video,
  } as unknown as MockIntersectionEntry;

  act(() => {
    observer?.callback([entry], observer as unknown as IntersectionObserver);
  });
};

export const setupVideoTest = () => {
  observers.length = 0;
  globalThis.IntersectionObserver =
    MockIntersectionObserver as unknown as typeof IntersectionObserver;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() =>
    Promise.resolve()
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
    () => undefined
  );
};

export const teardownVideoTest = () => {
  globalThis.IntersectionObserver = originalIntersectionObserver;
  vi.restoreAllMocks();
};
