import type { CreaseEdgeShading, FaceCreaseShading } from "@/lib/map-fold";

const CREASE_AO_RGB = "26,22,16";
const CREASE_BOUNCE_RGB = "255,241,214";
const ZERO_ALPHA = /,0(?:\.0+)?\)$/u;

type CreaseDirection = "to right" | "to left" | "to bottom" | "to top";

const appendEdgeCreaseGradients = (
  direction: CreaseDirection,
  edge: CreaseEdgeShading,
  lampOn: boolean,
  aoLayers: string[],
  bounceLayers: string[]
) => {
  if (edge.valleyDepth <= 0) {
    return;
  }
  const depth = edge.valleyDepth;
  const ao = Math.min(0.65, edge.occlusion * (lampOn ? 1.08 : 1));
  const bounce = Math.min(0.24, edge.bounce * (lampOn ? 1.15 : 1));

  // Deep V-groove ambient occlusion tucked into the hinge, fading over 28-42%.
  if (ao > 0.001) {
    const reach = 28 + 14 * depth;
    const stop1 = (reach * 0.22).toFixed(1);
    const stop2 = (reach * 0.55).toFixed(1);
    const stop3 = reach.toFixed(1);
    aoLayers.push(
      `linear-gradient(${direction}, rgba(${CREASE_AO_RGB},${ao.toFixed(3)}) 0%, rgba(${CREASE_AO_RGB},${(ao * 0.56).toFixed(3)}) ${stop1}%, rgba(${CREASE_AO_RGB},${(ao * 0.18).toFixed(3)}) ${stop2}%, rgba(${CREASE_AO_RGB},0) ${stop3}%)`
    );
  }

  // 1-bounce warm paper interreflection peaking just outside the dark root.
  if (bounce > 0.001) {
    const start = (5 + 2 * depth).toFixed(1);
    const peak = (16 + 8 * depth).toFixed(1);
    const end = (42 + 16 * depth).toFixed(1);
    bounceLayers.push(
      `linear-gradient(${direction}, rgba(${CREASE_BOUNCE_RGB},0) 0%, rgba(${CREASE_BOUNCE_RGB},${(bounce * 0.35).toFixed(3)}) ${start}%, rgba(${CREASE_BOUNCE_RGB},${bounce.toFixed(3)}) ${peak}%, rgba(${CREASE_BOUNCE_RGB},0) ${end}%)`
    );
  }
};

/**
 * Builds the sibling shade layer's CSS background: V-groove occlusion above
 * 1-bounce warm paper interreflection above directional facet shading. Drops
 * cleanly to `""` when every layer is transparent (flat at rest).
 */
export const buildFaceShadeBackground = (
  stops: readonly string[],
  crease: FaceCreaseShading,
  frontUp: boolean,
  lampOn: boolean
) => {
  const aoLayers: string[] = [];
  const bounceLayers: string[] = [];
  // `backShade` is flipped with `rotateY(180deg)`, mirroring CSS left/right.
  const leftEdge = frontUp ? crease.left : crease.right;
  const rightEdge = frontUp ? crease.right : crease.left;
  appendEdgeCreaseGradients(
    "to right",
    leftEdge,
    lampOn,
    aoLayers,
    bounceLayers
  );
  appendEdgeCreaseGradients(
    "to left",
    rightEdge,
    lampOn,
    aoLayers,
    bounceLayers
  );
  appendEdgeCreaseGradients(
    "to bottom",
    crease.top,
    lampOn,
    aoLayers,
    bounceLayers
  );
  appendEdgeCreaseGradients(
    "to top",
    crease.bottom,
    lampOn,
    aoLayers,
    bounceLayers
  );

  const hasTint = stops.some((stop) => !ZERO_ALPHA.test(stop));
  if (aoLayers.length === 0 && bounceLayers.length === 0 && !hasTint) {
    return "";
  }
  const layers = [...aoLayers, ...bounceLayers];
  if (hasTint) {
    layers.push(`linear-gradient(to right, ${stops.join(", ")})`);
  }
  return layers.join(", ");
};
