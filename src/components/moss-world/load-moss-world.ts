type MossWorldModule = typeof import("./moss-world");

let loadedMossWorldModule: MossWorldModule | null = null;
let mossWorldLoadPromise: Promise<MossWorldModule> | null = null;

/**
 * Moss World stays out of the root's static import graph. Hovering the
 * paper plane prewarms the JS chunk and WebGPU pipelines before takeoff.
 */
export const loadMossWorld = (): Promise<MossWorldModule> => {
  if (!mossWorldLoadPromise) {
    mossWorldLoadPromise = import("./moss-world").then((module) => {
      loadedMossWorldModule = module;
      return module;
    });
  }
  return mossWorldLoadPromise;
};

/** Returns the already-loaded module synchronously if hover prewarming completed. */
export const getLoadedMossWorld = (): MossWorldModule | null =>
  loadedMossWorldModule;

export const warmMossWorld = () => {
  loadMossWorld()
    .then((module) => module.warmMossWorld())
    .catch(() => {
      // Retried on click.
    });
};
