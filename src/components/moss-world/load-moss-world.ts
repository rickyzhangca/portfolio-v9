/**
 * Moss World and its full-viewport Sweep wave stay out of the root's static
 * import graph. Hovering the fun-projects card prewarms both chunks so the
 * transition starts immediately on click.
 */
export const loadMossWorld = () => import("./moss-world");

export const loadMossSweep = () => import("./moss-sweep");

export const warmMossWorld = () => {
  loadMossSweep().catch(() => {
    // Retried on click.
  });
  loadMossWorld()
    .then((module) => module.warmMossWorld())
    .catch(() => {
      // Retried on click.
    });
};
