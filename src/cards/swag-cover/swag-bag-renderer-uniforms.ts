import type { BagProgram } from "./swag-bag-renderer-program";
import type { BagFrame } from "./swag-bag-renderer-types";

/** Sets the uniforms a frame changes: its light, the finger and the zip. */
export const setFrameUniforms = (
  gl: WebGL2RenderingContext,
  locations: BagProgram["locations"],
  frame: BagFrame
) => {
  const { light } = frame;
  gl.uniform1f(locations.pixel, frame.pixelScale);
  gl.uniform1f(locations.fill, frame.fill);
  gl.uniform3f(
    locations.finger,
    frame.finger.x,
    frame.finger.y,
    frame.finger.amount
  );
  gl.uniform1fv(locations.zipProfile, frame.zipProfile);
  gl.uniform1f(locations.zipOpen, Math.max(...frame.zipProfile));
  gl.uniform3f(locations.ambient, ...light.ambient);
  const { strip } = light;
  gl.uniform4f(locations.stripA, strip.a.x, strip.a.y, strip.a.z, strip.night);
  gl.uniform4f(locations.stripB, strip.b.x, strip.b.y, strip.b.z, strip.glow);
  gl.uniform1f(locations.rigScale, strip.scale);
  gl.uniform4f(locations.look, ...light.look);
  gl.uniform1f(locations.env, light.env);
  gl.uniform3f(locations.envTint, ...light.envTint);
  gl.uniform3f(locations.keyColor, ...light.keyColor);
  gl.uniform3f(
    locations.keyPosition,
    light.keyPosition.x,
    light.keyPosition.y,
    light.keyPosition.z
  );
};
