import { ARRIVAL, DEPARTURE, STEAM_SHEET } from "@/lib/flux-charge";
import {
  FLASH_ROOM,
  MARGIN,
  ORB_Y,
  TRACKS,
  TRAIL_MARGIN,
} from "./charge-config";
import type { TripBounds, TripTrails } from "./trip-renderer";

export const getChargeBounds = (
  width: number,
  height: number,
  igniteAt: number,
  burning: TripTrails[],
  arriving: boolean,
  departing: boolean,
  orbAt?: number
): TripBounds => {
  let left = -MARGIN;
  let top = -MARGIN;
  let right = width + MARGIN;
  let bottom = height + MARGIN;
  if (orbAt !== undefined) {
    left = Math.min(left, orbAt - 190);
    top = Math.min(top, height * ORB_Y - 175);
    bottom = Math.max(bottom, height * ORB_Y + 175);
  }
  let flashAt: number | undefined;
  if (arriving) {
    flashAt = ARRIVAL.slidePx;
  } else if (departing) {
    flashAt = -DEPARTURE.slicePx;
  }
  if (flashAt !== undefined) {
    left = Math.min(left, flashAt - FLASH_ROOM.x);
    right = Math.max(right, flashAt + FLASH_ROOM.x);
    top = Math.min(top, height * ORB_Y - FLASH_ROOM.y);
    bottom = Math.max(bottom, height * ORB_Y + FLASH_ROOM.y);
  }
  if (arriving) {
    const { region } = STEAM_SHEET;
    left = Math.min(left, width / 2 + region.left);
    right = Math.max(right, width / 2 + region.left + region.width);
    top = Math.min(top, height / 2 + region.top);
    bottom = Math.max(bottom, height / 2 + region.top + region.height);
  }
  for (const trail of burning) {
    if (trail.elapsed < igniteAt - 30) {
      continue;
    }
    left = Math.min(
      left,
      trail.shift.x - DEPARTURE.slicePx - trail.length - TRAIL_MARGIN.behind
    );
    right = Math.max(right, trail.shift.x + width + TRAIL_MARGIN.behind);
    top = Math.min(
      top,
      trail.shift.y + height * TRACKS.rows[0] - TRAIL_MARGIN.above
    );
    bottom = Math.max(
      bottom,
      trail.shift.y + height * TRACKS.rows[1] + TRAIL_MARGIN.below
    );
  }
  const x = Math.floor(left);
  const y = Math.floor(top);
  return {
    height: Math.ceil(bottom) - y,
    width: Math.ceil(right) - x,
    x,
    y,
  };
};
