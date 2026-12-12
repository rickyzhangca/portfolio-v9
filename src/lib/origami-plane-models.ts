import { buildArrowheadModel } from "./origami-plane-arrowhead";
import { buildBasicDartModel } from "./origami-plane-dart";
import type { OrigamiModel, PaperPlaneVariant } from "./origami-plane-types";

export const ARROWHEAD_MODEL: OrigamiModel = buildArrowheadModel();
export const BASIC_DART_MODEL: OrigamiModel = buildBasicDartModel();

export const ORIGAMI_MODELS: Record<PaperPlaneVariant, OrigamiModel> = {
  arrowhead: ARROWHEAD_MODEL,
  "basic-dart": BASIC_DART_MODEL,
};

export const getOrigamiModel = (variant: PaperPlaneVariant): OrigamiModel =>
  ORIGAMI_MODELS[variant];
