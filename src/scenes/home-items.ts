import type { CanvasItem } from "@/types/canvas";
import { companyStacks } from "./data/companies";
import {
  aboutItem,
  id1Item,
  profilePicItem,
  resumeItem,
} from "./data/single-items-profile";
import { writingStack } from "./data/writing";

export const createHomeItems = (
  desktopItems: readonly CanvasItem[] = []
): CanvasItem[] => [
  ...companyStacks,
  resumeItem,
  aboutItem,
  profilePicItem,
  id1Item,
  ...desktopItems,
  writingStack,
];
