type MossWorldModule = typeof import("./moss-world");

let loadedMossWorldModule: MossWorldModule | null = null;
let mossWorldLoadPromise: Promise<MossWorldModule> | null = null;

/**
 * Moss World stays out of the root's static import graph. Hovering the
 * fun-projects card prewarms both the JS chunk and WebGPU pipelines so
 * clicking a keycap mounts Moss World synchronously with zero transition lag.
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

export const loadMossSweep = () => import("./moss-sweep");

export const warmMossWorld = () => {
  loadMossWorld()
    .then((module) => module.warmMossWorld())
    .catch(() => {
      // Retried on click.
    });
};
