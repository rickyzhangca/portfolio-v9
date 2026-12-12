import { act, fireEvent, render, waitFor } from "@testing-library/react";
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

  it("defers video loading and autoplay until it is visible", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    expect(video.getAttribute("src")).toBeNull();
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.autoplay).toBe(false);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(observers[0]?.observe).toHaveBeenCalledExactlyOnceWith(video);

    intersectVideo(video, true, true);

    expect(video.getAttribute("src")).toBe("/demo.mov");
    expect(video.getAttribute("preload")).toBe("auto");
    expect(video.autoplay).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
  });

  it("updates video aspect ratio after metadata loads", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    Object.defineProperty(video, "videoWidth", {
      value: 1920,
      configurable: true,
    });
    Object.defineProperty(video, "videoHeight", {
      value: 1080,
      configurable: true,
    });

    fireEvent.loadedMetadata(video);

    expect(video.style.aspectRatio).toBe("1.7777777777777777 / 1");
  });

  it("reveals video only after playback starts", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    expect(video.style.opacity).toBe("0");

    fireEvent.loadedData(video);
    expect(video.style.opacity).toBe("0");

    fireEvent.playing(video);
    expect(video.style.opacity).toBe("1");
  });

  it("pauses and unloads videos when they leave the viewport", () => {
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    intersectVideo(video, false);

    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.getAttribute("src")).toBeNull();
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.autoplay).toBe(false);
  });

  it("does not replay or pause visible videos for ancestor transforms", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play");
    const { container } = render(
      <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
    );

    const video = getVideoElement(container);
    intersectVideo(video, true, true);
    await waitFor(() => {
      expect(play).toHaveBeenCalledTimes(1);
    });

    const ancestor = video.parentElement;
    if (!ancestor) {
      throw new TypeError("Expected a video wrapper");
    }
    ancestor.style.transform = "translateX(8px)";
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    intersectVideo(video, true, true);

    expect(video.getAttribute("src")).toBe("/demo.mov");
    expect(play).toHaveBeenCalledTimes(1);
    expect(video.pause).not.toHaveBeenCalled();
  });

  it("does not load when an intersecting video is hidden by an ancestor", async () => {
    const { container } = render(
      <div style={{ visibility: "hidden" }}>
        <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
      </div>
    );

    const video = getVideoElement(container);
    intersectVideo(video, true);
    expect(video.getAttribute("src")).toBeNull();

    const hiddenAncestor = container.querySelector("div");
    if (!hiddenAncestor) {
      throw new TypeError("Expected a visibility wrapper");
    }
    hiddenAncestor.style.visibility = "visible";

    await waitFor(() => {
      expect(video.getAttribute("src")).toBe("/demo.mov");
    });
  });

  it("checks inherited opacity and updates when measurement visibility changes", async () => {
    const { container } = render(
      <div style={{ opacity: 0 }}>
        <MarkdownRenderer content={"![Demo Video](/demo.mov)"} />
      </div>
    );

    const video = getVideoElement(container);
    intersectVideo(video, true);
    expect(video.getAttribute("src")).toBeNull();

    const hiddenAncestor = container.querySelector("div");
    if (!hiddenAncestor) {
      throw new TypeError("Expected an opacity wrapper");
    }
    hiddenAncestor.style.opacity = "1";

    await waitFor(() => {
      expect(video.getAttribute("src")).toBe("/demo.mov");
    });
  });
});
