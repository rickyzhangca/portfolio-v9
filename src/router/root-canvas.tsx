import { lazy, type RefObject, Suspense } from "react";
import { isCompactViewport } from "@/lib/canvas-layout";

const CanvasApp = lazy(() => {
  const viewportWidth = window.innerWidth;
  // Choose before importing the canvas so Vite preloads the shared and
  // desktop-only dependencies in parallel rather than from item renders.
  if (isCompactViewport(viewportWidth)) {
    return import("../app-compact").then(({ CompactApp }) => ({
      default: () => <CompactApp viewportWidth={viewportWidth} />,
    }));
  }
  return import("../app-desktop").then(({ DesktopApp }) => ({
    default: DesktopApp,
  }));
});

interface RootCanvasProps {
  articleOpen: boolean;
  canvasWindowRef: RefObject<HTMLDivElement | null>;
  mossCoversDesk: boolean;
  showCanvas: boolean;
  showMossWorld: boolean;
  showTimeMachine: boolean;
}

export function renderRootCanvas({
  articleOpen,
  canvasWindowRef,
  mossCoversDesk,
  showCanvas,
  showMossWorld,
  showTimeMachine,
}: RootCanvasProps) {
  return (
    <div
      aria-hidden={
        !showCanvas || articleOpen || showTimeMachine || mossCoversDesk
      }
      className={showCanvas && !mossCoversDesk ? "fixed inset-0" : "hidden"}
      inert={!showCanvas || articleOpen || showTimeMachine || showMossWorld}
      ref={canvasWindowRef}
    >
      <Suspense fallback={null}>
        <CanvasApp />
      </Suspense>
    </div>
  );
}
