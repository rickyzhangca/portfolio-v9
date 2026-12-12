import type { ProjectCardInstance } from "@/cards/registry";

export const createMockCard = (
  id: string,
  width = 100,
  height = 100
): ProjectCardInstance => ({
  content: { description: "Test", image: "", title: "Test" },
  id,
  kind: "project",
  size: { height, width },
});
