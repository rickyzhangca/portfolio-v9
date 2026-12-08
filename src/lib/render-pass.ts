/**
 * What the lit desk draws: the finished picture (`final`), or every lit
 * surface's shading normal as colour (`normals`, `N * 0.5 + 0.5`), which
 * shows the geometry the lamp lights.
 */
export type RenderPass = "final" | "normals";

/** The pass as the studio rig carries it to the shaders (`rig.look.w`). */
export const RENDER_PASS_INDEX: Record<RenderPass, number> = {
  final: 0,
  normals: 1,
};
