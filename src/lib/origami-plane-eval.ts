import {
  rotatePointAroundAxis,
  rotateVecAroundAxis,
  normalize3,
  smoothstep,
} from "./origami-plane-math";
import type { OrigamiPanelDef, Vec3 } from "./origami-plane-types";
import { STACK_RANK_THICKNESS_PX } from "./origami-plane-types";

export const evalPanelPointRaw = (
  panel: OrigamiPanelDef,
  s: number,
  t: number,
  sheetLength: number,
  foldProgress: number
): { normal: Vec3; pos: Vec3 } => {
  let pos: Vec3 = [sheetLength - t, s, 0];
  let normal: Vec3 = [0, 0, 1];
  let curZStack = 0;
  let appliedStackTo3D = false;

  for (const st of panel.steps) {
    const u = smoothstep(st.window[0], st.window[1], foldProgress);
    if (st.is3D && !appliedStackTo3D) {
      pos = [pos[0], pos[1], pos[2] + curZStack];
      appliedStackTo3D = true;
    }
    if (u > 0) {
      const ang = st.angleRad * u;
      pos = rotatePointAroundAxis(pos, st.origin, st.axis, ang);
      normal = rotateVecAroundAxis(normal, st.axis, ang);
    }
    if (!st.is3D) {
      const targetZ = -st.postRank * STACK_RANK_THICKNESS_PX;
      curZStack = (1 - u) * curZStack + u * targetZ;
    }
  }
  if (!appliedStackTo3D) {
    pos = [pos[0], pos[1], pos[2] + curZStack];
  }
  return { normal: normalize3(normal), pos };
};
