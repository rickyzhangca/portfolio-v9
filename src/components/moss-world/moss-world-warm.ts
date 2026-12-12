import { warmMossRenderer } from "./moss-renderer";
import { warmFirstMossStill } from "./moss-world-still";

/**
 * Prepares the renderer and just the still the paper plane opens on.
 */
export const warmMossWorld = (): void => {
  warmMossRenderer();
  warmFirstMossStill();
};
