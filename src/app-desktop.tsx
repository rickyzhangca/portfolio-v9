import { DesktopCanvasContentProvider } from "@/components/canvas/desktop-canvas-content";
import { DESKTOP_CANVAS_LAYOUT } from "@/lib/canvas-layout";
import { initialItems } from "@/scenes/home-scene";
import { App } from "./app";

export const DesktopApp = () => (
  <DesktopCanvasContentProvider>
    <App initialItems={initialItems} layout={DESKTOP_CANVAS_LAYOUT} />
  </DesktopCanvasContentProvider>
);
