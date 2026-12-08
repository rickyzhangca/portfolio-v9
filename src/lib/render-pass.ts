/**
 * What every lit surface draws, one at a time:
 * - `final`: the finished picture.
 * - `normals`: its shading normal as colour (`N * 0.5 + 0.5`).
 * - `clay`: one matte white material under the same lights.
 * - `albedo`: its base colour, unlit.
 * - `occlusion`: how much of the room reaches it (baked AO, contact and
 *   neighbours' shadows) as grey.
 * - `height`: its height above the desk as colour, with contours.
 */
export type RenderPass =
  | "final"
  | "normals"
  | "clay"
  | "albedo"
  | "occlusion"
  | "height";

/** The pass as the studio rig carries it to the shaders (`rig.look.w`). */
export const RENDER_PASS_INDEX: Record<RenderPass, number> = {
  final: 0,
  normals: 1,
  clay: 2,
  albedo: 3,
  occlusion: 4,
  height: 5,
};

/**
 * What can be drawn over the desk, any together and over any pass:
 * - `proxies`: the 3D box each caster's shadow comes from, and where it lands.
 * - `rig`: the light itself, its falloff, the softbox and the lamp loop's state.
 * - `redraws`: each GPU surface flashing as it presents a frame.
 * - `resolution`: each GPU surface's pixels per screen pixel.
 */
export type RenderOverlay = "proxies" | "rig" | "redraws" | "resolution";

export type RenderOverlays = Readonly<Record<RenderOverlay, boolean>>;

export const NO_RENDER_OVERLAYS: RenderOverlays = {
  proxies: false,
  redraws: false,
  resolution: false,
  rig: false,
};

export const hasRenderOverlay = (overlays: RenderOverlays) =>
  Object.values(overlays).some(Boolean);
