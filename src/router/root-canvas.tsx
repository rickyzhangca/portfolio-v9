import { lazy, type RefObject, Suspense } from "react";

const CanvasApp = lazy(() =>
  import("../app").then((module) => ({ default: module.App }))
);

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
