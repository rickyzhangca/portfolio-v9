import { createContext } from "react";
import type { renderDesktopCard } from "@/cards/render-desktop-card";
import type { FunProjectGroup } from "@/components/groups/fun-project-group";
import type { SwagGroup } from "@/components/groups/swag-group";

interface DesktopCanvasContent {
  FunProjectGroup: typeof FunProjectGroup;
  renderCard: typeof renderDesktopCard;
  SwagGroup: typeof SwagGroup;
}

export const DesktopCanvasContentContext =
  createContext<DesktopCanvasContent | null>(null);
