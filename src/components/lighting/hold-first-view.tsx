import { useEffect } from "react";
import { holdFolderReadiness } from "./folder-readiness";

/**
 * Keeps the canvas's first view waiting while it is mounted. Lazily loaded
 * lit surfaces render it as their Suspense fallback: their chunk arrived
 * just as the folders let the scene rise, so they mounted too late to hold
 * it, then faded from their plain DOM look to their lit one in view. Once the
 * chunk is in, the surface holds the view itself (`holdsEntrance`) until its
 * first frame.
 */
export const HoldFirstView = () => {
  useEffect(() => holdFolderReadiness(), []);
  return null;
};
