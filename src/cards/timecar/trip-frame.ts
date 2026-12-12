import { ARRIVAL } from "@/lib/flux-charge";
import type { TripFrame, TripGeometry } from "./trip-types";
import type { TripUniforms } from "./trip-uniforms";

export const writeTripFrame = (
  gl: WebGL2RenderingContext,
  locations: TripUniforms,
  frame: TripFrame,
  geometry: TripGeometry,
  pixelWidth: number,
  pixelHeight: number
) => {
  gl.uniform2f(locations.resolution, pixelWidth, pixelHeight);
  gl.uniform1f(locations.scale, frame.scale);
  gl.uniform2f(locations.origin, -frame.bounds.x, -frame.bounds.y);
  gl.uniform1f(locations.time, frame.time);
  const [newest, older] = frame.trails;
  gl.uniform4f(
    locations.trails,
    (newest?.elapsed ?? 0) / 1000,
    newest?.length ?? 0,
    (older?.elapsed ?? 0) / 1000,
    older?.length ?? 0
  );
  gl.uniform4f(
    locations.trailShift,
    newest?.shift.x ?? 0,
    newest?.shift.y ?? 0,
    older?.shift.x ?? 0,
    older?.shift.y ?? 0
  );
  gl.uniform4f(
    locations.car,
    frame.car.offset,
    frame.car.glare,
    frame.car.frost,
    frame.car.standing ? 1 : 0
  );
  gl.uniform2f(locations.blur, frame.car.blur.reach, frame.car.blur.share);
  gl.uniform2f(
    locations.arrival,
    frame.arrival < 0 ? -1 : frame.arrival / 1000,
    ARRIVAL.slidePx
  );
  gl.uniform1f(locations.vapour, frame.vapour);
  gl.uniform2f(locations.clip, frame.clip.from, frame.clip.to);
  gl.uniform4f(
    locations.rift,
    frame.rift.x,
    frame.rift.open,
    frame.rift.since < 0 ? -1 : frame.rift.since / 1000,
    frame.rift.heat
  );
  gl.uniform1f(locations.orb, frame.rift.orb);
  gl.uniform4f(
    locations.impact,
    frame.impact?.kickX ?? 0,
    frame.impact?.kickY ?? 0,
    frame.impact?.surge ?? 0,
    frame.impact?.pulse ?? 1
  );
  gl.uniform3f(locations.skid, ARRIVAL.slidePx, geometry.front, frame.skid);
  const { lamp } = frame;
  gl.uniform4f(
    locations.lamp,
    lamp?.x ?? 0,
    lamp?.y ?? 0,
    lamp?.height ?? 1,
    lamp ? 1 : 0
  );
  gl.uniform2f(
    locations.steam,
    frame.steam.amount,
    Math.max(0, frame.steam.since) / 1000
  );
};
