import { type ComponentType, lazy, useEffect, useState } from "react";
import type { DocumentModalsProps } from "@/components/documents/document-modals";
import { whenPageIdle } from "@/hooks/page-idle";
import type { ActiveDocument } from "@/hooks/use-canvas-interactions";

// The dimmed room and its shadow loop exist only under the lamp.
export const DeskLampRoom = lazy(() =>
  import("@/components/lighting/desk-lamp-room").then((module) => ({
    default: module.DeskLampRoom,
  }))
);

// Desktop chrome stays out of the static graph, but loads while the scene
// prepares its first view rather than waiting for the window load event.
export const CanvasControls = lazy(() =>
  import("./canvas-controls").then((module) => ({
    default: module.CanvasControls,
  }))
);

type DocumentModalsComponent = ComponentType<DocumentModalsProps>;
let documentModalsPromise: Promise<DocumentModalsComponent> | undefined;
let cachedDocumentModals: DocumentModalsComponent | null = null;
const loadDocumentModals = () => {
  documentModalsPromise ??= import(
    "@/components/documents/document-modals"
  ).then((module) => {
    cachedDocumentModals = module.DocumentModals;
    return module.DocumentModals;
  });
  return documentModalsPromise;
};

export const useDocumentModals = (
  activeDocument: ActiveDocument,
  articleOpen: boolean
) => {
  const [DocumentModals, setDocumentModals] =
    useState<DocumentModalsComponent | null>(() => cachedDocumentModals);

  // Prewarm document modals once the first view settles (or immediately if a
  // modal opens before idle), keeping `@base-ui/react/dialog` out of initial JS.
  useEffect(() => {
    if (DocumentModals) {
      return;
    }
    let cancelled = false;
    const warm = () => {
      loadDocumentModals()
        .then((component) => {
          if (!cancelled) {
            setDocumentModals(() => component);
          }
        })
        .catch(() => {
          // Retried if a modal opens later.
        });
    };
    if (activeDocument !== null || articleOpen) {
      warm();
    } else {
      whenPageIdle()
        .then(() => {
          if (!cancelled) {
            warm();
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [DocumentModals, activeDocument, articleOpen]);
  return DocumentModals;
};
