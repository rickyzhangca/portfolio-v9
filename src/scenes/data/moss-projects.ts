import type { MossProject } from "@/lib/moss-project";
import { mossProjectsA } from "./moss-projects-a";
import { mossProjectsB } from "./moss-projects-b";

/**
 * Concrete 9-project catalogue for Moss World.
 * Order matches `funProjects` (0..8) 1-to-1 so keycap index maps directly to station index.
 */
export const mossProjects: readonly MossProject[] = [
  ...mossProjectsA,
  ...mossProjectsB,
] as const;
