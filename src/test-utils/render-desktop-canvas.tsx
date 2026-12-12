import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { DesktopCanvasContentProvider } from "@/components/canvas/desktop-canvas-content";

export const renderWithDesktopCanvas = (ui: ReactNode) =>
  render(ui, { wrapper: DesktopCanvasContentProvider });
