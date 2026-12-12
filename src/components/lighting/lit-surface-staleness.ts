import type { SurfaceView } from "./lit-surface-types";

/**
 * How far the lamp has moved since the drawn frame, in local px as seen from
 * right under it. Shading follows how steeply the light falls on the
 * surface, which a step of the lamp changes less the further away it hangs:
 * travel is scaled by the square of the lamp's height over its distance to
 * the nearest point of the surface.
 */
export const lightStaleness = (
  drawn: SurfaceView["light"],
  view: Pick<SurfaceView, "height" | "light" | "width">
) => {
  const { light, width, height } = view;
  const travel = Math.hypot(
    light.x - drawn.x,
    light.y - drawn.y,
    light.z - drawn.z
  );
  const outsideX = Math.max(0, -light.x, light.x - width);
  const outsideY = Math.max(0, -light.y, light.y - height);
  const reach = Math.hypot(outsideX, outsideY, light.z);
  return reach > 0 ? travel * (light.z / reach) ** 2 : travel;
};
