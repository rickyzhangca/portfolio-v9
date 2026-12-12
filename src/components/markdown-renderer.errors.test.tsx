import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownRenderer } from "./markdown-renderer";
import {
  getVideoElement,
  intersectVideo,
  observers,
  setupVideoTest,
  teardownVideoTest,
} from "./markdown-renderer-test-helpers";

describe("MarkdownRenderer", () => {
  beforeEach(setupVideoTest);

  afterEach(teardownVideoTest);

  it("does not let the hidden loading style block visible video activation", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    expect(video.style.opacity).toBe("0");
    intersectVideo(video, true, false);

    expect(video.getAttribute("src")).toBe("/demo.mov");
    expect(video.autoplay).toBe(true);
  });

  it("announces media load failures instead of swallowing them", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    fireEvent.error(video);

    expect(screen.getByRole("alert").textContent).toBe(
      "Video could not be loaded."
    );
  });

  it("shows native controls when autoplay is blocked", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play");
    play.mockImplementationOnce(() =>
      Promise.reject(
        Object.assign(new Error("autoplay blocked"), {
          name: "NotAllowedError",
        })
      )
    );
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);

    await waitFor(() => {
      expect(video.controls).toBe(true);
    });
    expect(video.style.opacity).toBe("1");
    expect(
      video.previousElementSibling?.classList.contains("pointer-events-none")
    ).toBe(true);
    fireEvent.playing(video);
    expect(video.controls).toBe(true);
  });

  it("announces rejected playback errors other than autoplay policy failures", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play");
    play.mockImplementationOnce(() =>
      Promise.reject(
        Object.assign(new Error("unsupported format"), {
          name: "NotSupportedError",
        })
      )
    );
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Video could not be loaded."
    );
  });

  it("resets media errors and readiness when the source changes", async () => {
    const { container, rerender } = render(
      <MarkdownRenderer content={"![Demo Video](/first.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    fireEvent.error(video);
    expect(screen.getByRole("alert")).toBeTruthy();

    rerender(<MarkdownRenderer content={"![Demo Video](/second.mov)"} />);
    const updatedVideo = getVideoElement(container);
    intersectVideo(updatedVideo, true, true);

    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
      expect(updatedVideo.getAttribute("src")).toBe("/second.mov");
    });
    expect(updatedVideo.style.opacity).toBe("0");
    expect(updatedVideo.controls).toBe(false);
  });

  it("disconnects visibility observation when a video unmounts", () => {
    const { unmount } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const [observer] = observers;
    unmount();

    expect(observer?.disconnect).toHaveBeenCalledTimes(1);
  });

  it("treats video URLs with query params as videos", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov?t=1770448620687)"} />
    );

    expect(container.querySelector("video")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
