import type { MossGlassLens } from "./moss-renderer-types";

export interface FlightLens {
  dy: number;
  /** The controls row's centre (CSS px): Close and the dock scale about it. */
  originX: number;
  originY: number;
  scale: number;
  visible: boolean;
}

/** Where `lens` lies while the controls row is scaled and moved in flight. */
export const getFlightLens = (
  lens: MossGlassLens,
  flight: FlightLens
): MossGlassLens => {
  const { dy, originX, originY, scale } = flight;
  return {
    ...lens,
    bevelWidth: (lens.bevelWidth ?? 22) * scale,
    cornerRadius: lens.cornerRadius * scale,
    height: lens.height * scale,
    refractStrength: (lens.refractStrength ?? 28) * scale,
    width: lens.width * scale,
    x: originX + (lens.x - originX) * scale,
    y: originY + (lens.y - originY) * scale + dy,
  };
};

/** The centre and top of the row Close and the dock share at rest. */
export const getRowBox = (lenses: readonly (MossGlassLens | null)[]) => {
  const boxes = lenses.filter((lens) => lens !== null);
  if (boxes.length === 0) {
    return null;
  }
  const left = Math.min(...boxes.map((lens) => lens.x));
  const right = Math.max(...boxes.map((lens) => lens.x + lens.width));
  const top = Math.min(...boxes.map((lens) => lens.y));
  const bottom = Math.max(...boxes.map((lens) => lens.y + lens.height));
  return { originX: (left + right) / 2, originY: (top + bottom) / 2, top };
};
