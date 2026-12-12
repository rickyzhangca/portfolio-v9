import { packReceiverProxies, RECEIVER_PROXIES_FLOATS } from "./desk-proxies";
import { packStudioRig, STUDIO_RIG_FLOATS } from "./lighting-rig";
import type { PaperFrame } from "./paper-renderer-types";

const PAPER_HEADER_FLOATS = 24;
const PAPER_CASTERS_OFFSET = PAPER_HEADER_FLOATS + STUDIO_RIG_FLOATS;
export const PAPER_FLOATS = PAPER_CASTERS_OFFSET + RECEIVER_PROXIES_FLOATS;

export const packPaperFrame = (
  frame: PaperFrame,
  stage: number,
  data: Float32Array
) => {
  data.set([
    frame.width,
    frame.height,
    frame.radius,
    frame.intensity,
    frame.light.x,
    frame.light.y,
    frame.light.z,
    frame.margin,
    frame.seed.x,
    frame.seed.y,
    frame.curl,
    frame.kind === "sheet" ? 0 : 1,
    frame.curlCorner.x,
    frame.curlCorner.y,
    frame.curlRadius,
    frame.relief,
    frame.texture.pulp,
    frame.texture.fibres,
    frame.texture.wrinkles,
    frame.receiverZ,
    frame.gloss,
    stage,
    0,
    0,
  ]);
  packStudioRig(frame.rig, data, PAPER_HEADER_FLOATS);
  packReceiverProxies(frame.shadows, data, PAPER_CASTERS_OFFSET);
};
