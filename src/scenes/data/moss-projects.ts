import type { MossProject } from "@/lib/moss-project";
import { mossProjectsA } from "./moss-projects-a";
import { mossProjectsB } from "./moss-projects-b";

/** Catalogue in Moss World's station order. */
export const mossProjects: readonly MossProject[] = [
  ...mossProjectsA,
  ...mossProjectsB,
] as const;
