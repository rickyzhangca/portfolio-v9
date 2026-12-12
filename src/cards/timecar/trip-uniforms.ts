import {
  ARRIVAL,
  DEPARTURE,
  getDriveDistance,
  getSliceTimes,
} from "@/lib/flux-charge";
import type { TripGeometry } from "./trip-types";

export const getTripUniforms = (
  gl: WebGL2RenderingContext,
  program: WebGLProgram
) => {
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  return {
    arrival: uniform("uArrival"),
    blur: uniform("uBlur"),
    burn: uniform("uBurn"),
    car: uniform("uCar"),
    clip: uniform("uClip"),
    drive: uniform("uDrive"),
    fire: uniform("uFire"),
    flashes: uniform("uFlashes"),
    impact: uniform("uImpact"),
    orb: uniform("uOrb"),
    origin: uniform("uOrigin"),
    pad: uniform("uPad"),
    rear: uniform("uRear"),
    resolution: uniform("uResolution"),
    rift: uniform("uRift"),
    rows: uniform("uRows"),
    scale: uniform("uScale"),
    scorchFade: uniform("uScorchFade"),
    size: uniform("uSize"),
    skid: uniform("uSkid"),
    steam: uniform("uSteam"),
    lamp: uniform("uLamp"),
    steamGrid: uniform("uSteamGrid"),
    steamRegion: uniform("uSteamRegion"),
    steamSheet: uniform("uSteamSheet"),
    fireGrid: uniform("uFireGrid"),
    fireSheet: uniform("uFireSheet"),
    fireTile: uniform("uFireTile"),
    texture: uniform("uCarTexture"),
    time: uniform("uTime"),
    trailShift: uniform("uTrailShift"),
    trails: uniform("uTrails"),
    vapour: uniform("uVapor"),
  };
};

export type TripUniforms = ReturnType<typeof getTripUniforms>;

export const setTripGeometry = (
  gl: WebGL2RenderingContext,
  locations: TripUniforms,
  geometry: TripGeometry,
  pad: number
) => {
  gl.uniform2f(locations.size, geometry.width, geometry.height);
  gl.uniform1f(locations.pad, pad);
  gl.uniform1f(locations.rear, geometry.rear);
  gl.uniform2f(locations.rows, geometry.rows[0], geometry.rows[1]);
  gl.uniform4f(
    locations.drive,
    DEPARTURE.driveFromMs / 1000,
    DEPARTURE.driveMs / 1000,
    DEPARTURE.drivePower,
    getDriveDistance(geometry.width)
  );
  gl.uniform3f(
    locations.fire,
    -DEPARTURE.slicePx,
    DEPARTURE.fireSpeed,
    getSliceTimes(geometry.width, geometry.rear).igniteAt / 1000
  );
  gl.uniform4f(
    locations.burn,
    DEPARTURE.igniteMs / 1000,
    DEPARTURE.flameHoldMs / 1000,
    DEPARTURE.flameFadeMs / 1000,
    DEPARTURE.smokeFadeMs / 1000
  );
  gl.uniform1f(locations.scorchFade, DEPARTURE.scorchFadeMs / 1000);
  const [first = 0, second = 0, third = 0] = ARRIVAL.flashesMs;
  gl.uniform3f(locations.flashes, first / 1000, second / 1000, third / 1000);
};
