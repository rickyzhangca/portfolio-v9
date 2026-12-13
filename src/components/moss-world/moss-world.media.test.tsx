import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mossProjects } from "@/scenes/data/moss-projects";
import { MossWorld, warmMossWorld } from "./moss-world";
import { mockAnimatedRenderer } from "./moss-world-test-support";

const rendererMocks = vi.hoisted(() => ({
  createMossRenderer: vi.fn(),
  warmMossRenderer: vi.fn(),
}));

vi.mock("./moss-renderer", () => rendererMocks);
// happy-dom never upgrades NumberFlow's element; the year's roll is the
// browser's to check.
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock("./moss-sweep", () => ({
  captureDeskSnapshot: () => null,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("warms one still, idles one more, and holds the GPU screen until the selected media is ready", async () => {
  const { renderer } = mockAnimatedRenderer(rendererMocks.createMossRenderer);
  const requests = new Map<string, HTMLImageElement>();
  const projectIcons = new Set(mossProjects.map((project) => project.icon));
  const imageSrc = vi.spyOn(HTMLImageElement.prototype, "src", "set");
  imageSrc.mockImplementation(function (this: HTMLImageElement, src: string) {
    if (!projectIcons.has(src)) {
      requests.set(src, this);
    }
  });
  const stillRequests = () =>
    imageSrc.mock.calls
      .map(([src]) => src)
      .filter((src) => !projectIcons.has(src));
  const videoSrc = vi
    .spyOn(HTMLMediaElement.prototype, "src", "set")
    .mockImplementation(() => undefined);
  const idleCallbacks: IdleRequestCallback[] = [];
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    idleCallbacks.push(callback)
  );
  vi.stubGlobal("cancelIdleCallback", vi.fn());
  const runIdle = () => {
    idleCallbacks.shift()?.({ didTimeout: false, timeRemaining: () => 20 });
  };
  const fpsr = mossProjects[0].slides[0].src;
  const fprints = mossProjects[1].slides[0].src;
  const [slides] = mossProjects[8].slides;
  if (slides.kind !== "video" || !slides.poster) {
    throw new Error("The Slides project needs a video poster");
  }

  warmMossWorld();
  expect(rendererMocks.warmMossRenderer).toHaveBeenCalledOnce();
  expect(stillRequests()).toEqual([fpsr]);

  render(<MossWorld initialIndex={0} onRequestClose={vi.fn()} />);
  await waitFor(() => expect(renderer.resize).toHaveBeenCalled());
  expect(stillRequests()).toEqual([fpsr]);
  const firstFrame = requests.get(fpsr);
  await act(async () => firstFrame?.dispatchEvent(new Event("load")));
  expect(renderer.setActiveMedia).toHaveBeenLastCalledWith(
    expect.objectContaining({ image: firstFrame }),
    null
  );

  runIdle();
  expect(stillRequests()).toEqual([fpsr, fprints]);
  expect(videoSrc).not.toHaveBeenCalled();

  const slidesButton = screen.getByRole("button", { name: "Slides" });
  fireEvent.focus(slidesButton);
  expect(stillRequests()).toEqual([fpsr, fprints, slides.poster]);
  expect(videoSrc).not.toHaveBeenCalled();
  expect(slidesButton.getAttribute("aria-current")).toBeNull();

  vi.mocked(renderer.setActiveMedia).mockClear();
  fireEvent.click(slidesButton);
  expect(videoSrc).toHaveBeenCalledExactlyOnceWith(slides.src);
  expect(slidesButton.getAttribute("aria-current")).toBe("true");
  expect(renderer.setActiveMedia).not.toHaveBeenCalled();

  const poster = requests.get(slides.poster);
  await act(async () => poster?.dispatchEvent(new Event("load")));
  expect(renderer.setActiveMedia).toHaveBeenLastCalledWith(
    expect.objectContaining({ image: poster }),
    expect.objectContaining({ image: firstFrame })
  );
});
