import { lazy } from "react";

// Loaded only when the desk lamp is switched on, outside the first view's JS.
export const LitPaperPlane = lazy(() =>
  import("@/components/lighting/lit-plane").then((module) => ({
    default: module.LitPaperPlane,
  }))
);

// Loaded lazily on hover/click so full-viewport flight stays out of initial JS.
export const loadPlaneFlightOverlay = () =>
  import("./plane-flight-overlay").then((module) => ({
    default: module.PlaneFlightOverlay,
  }));
export const PlaneFlightOverlay = lazy(loadPlaneFlightOverlay);
