import type { ComponentType } from "react";
import type { FluxCharge as FluxChargeComponent } from "./flux-charge";

export type FluxChargeType = ComponentType<
  Parameters<typeof FluxChargeComponent>[0]
>;

let fluxCharge: Promise<FluxChargeType> | undefined;

// The effect stays out of the first load; the first hover or focus loads it.
export const loadFluxCharge = () => {
  fluxCharge ??= import("./flux-charge").then((module) => module.FluxCharge);
  return fluxCharge;
};
