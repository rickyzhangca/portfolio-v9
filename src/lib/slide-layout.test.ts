import { describe, expect, it } from "vitest";
import {
  getDeskEnvelopePose,
  getDeskFrame,
  getInsertedSlidePose,
  getQueueEnvelopePose,
  getSlideInEnvelopePose,
  getSlotMouthPose,
  getViewerLayout,
  rotateOffset,
  SLIDE_IN_ENVELOPE,
  SLOT_FITS_SLIDE,
  toScreenPose,
} from "./slide-layout";
import { SV1_MODULE, SV1_SIZE } from "./sv1";

describe("slide layout", () => {
  it("heaps the envelopes beside SV-1 and over its glass, clear of the controls", () => {
    const poses = Array.from({ length: 9 }, (_, index) =>
      getDeskEnvelopePose(index)
    );
    expect(new Set(poses.map((pose) => `${pose.x},${pose.y}`)).size).toBe(9);
    for (const pose of poses) {
      expect(pose.x).toBeLessThan(SV1_MODULE.width);
    }
    // A tenth envelope repeats the heap a little further on.
    expect(getDeskEnvelopePose(9).x).toBeGreaterThan(getDeskEnvelopePose(0).x);
  });

  it("frames SV-1 and the whole heap on the desk", () => {
    const frame = getDeskFrame(9);
    expect(frame.device.x).toBeGreaterThan(0);
    expect(frame.device.y).toBeGreaterThan(0);
    expect(frame.width).toBeGreaterThanOrEqual(frame.device.x + SV1_SIZE.width);
    expect(frame.height).toBeGreaterThanOrEqual(
      frame.device.y + SV1_SIZE.height
    );
    for (let index = 0; index < 9; index += 1) {
      const pose = getDeskEnvelopePose(index);
      expect(frame.device.x + pose.x).toBeGreaterThan(0);
      expect(frame.device.x + pose.x).toBeLessThan(frame.width);
      expect(frame.device.y + pose.y).toBeGreaterThan(0);
      expect(frame.device.y + pose.y).toBeLessThan(frame.height);
    }
  });

  it("rotates offsets clockwise on screen", () => {
    const quarter = rotateOffset(0, 1, 90);
    expect(quarter.x).toBeCloseTo(-1);
    expect(quarter.y).toBeCloseTo(0);
  });

  it("keeps a slide in its envelope as the envelope turns", () => {
    const envelope = { rotate: 90, scale: 2, x: 100, y: 200 };
    const slide = getSlideInEnvelopePose(envelope, false);
    expect(slide.rotate).toBe(90);
    // Resting on the bottom fold, which faces left once turned.
    expect(slide.x).toBeCloseTo(100 - SLIDE_IN_ENVELOPE.y * 2);
    expect(slide.y).toBeCloseTo(200);
    expect(getSlideInEnvelopePose(envelope, true).rotate).toBe(0);
  });

  it("lifts SV-1 to the right with room for the card below", () => {
    const layout = getViewerLayout(1440, 900);
    const { device } = layout;
    expect(device.x + SV1_SIZE.width * device.scale).toBeLessThanOrEqual(1440);
    expect(device.y + SV1_SIZE.height * device.scale).toBeLessThan(900 - 180);
    expect(layout.queueX).toBeLessThan(device.x);
  });

  it("centres the current envelope on the slot and stacks the rest away", () => {
    const layout = getViewerLayout(1440, 900);
    const current = getQueueEnvelopePose(layout, 3, 3);
    expect(Math.abs(current.y - layout.slotY)).toBeLessThan(8);
    expect(getQueueEnvelopePose(layout, 2, 3).y).toBeLessThan(current.y);
    expect(getQueueEnvelopePose(layout, 4, 3).y).toBeGreaterThan(current.y);
    // Envelopes lie on their side, opening towards SV-1.
    expect(Math.abs(current.rotate - 90)).toBeLessThanOrEqual(5);
  });

  it("passes the slot's mouth on its way behind the display", () => {
    const layout = getViewerLayout(1440, 900);
    const mouth = getSlotMouthPose(layout);
    const seated = getInsertedSlidePose(layout);
    expect(mouth.x).toBeLessThan(layout.device.x);
    expect(seated.x).toBeGreaterThan(layout.device.x);
    expect(mouth.y).toBe(seated.y);
    expect(SLOT_FITS_SLIDE).toBe(true);
  });

  it("maps desk poses through the camera", () => {
    expect(
      toScreenPose({ rotate: 4, scale: 1, x: 10, y: 20 }, { x: 5, y: 6 }, 2)
    ).toEqual({ rotate: 4, scale: 2, x: 25, y: 46 });
  });
});
