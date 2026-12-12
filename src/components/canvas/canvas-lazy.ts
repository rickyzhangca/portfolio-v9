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
  ).then(
    (module) => {
      cachedDocumentModals = module.DocumentModals;
      return module.DocumentModals;
    },
    (error: unknown) => {
      documentModalsPromise = undefined;
      throw error;
    }
  );
  return documentModalsPromise;
};

export const useDocumentModals = (
  activeDocument: ActiveDocument,
  articleOpen: boolean,
  entranceSettled: boolean
) => {
  const [DocumentModals, setDocumentModals] =
    useState<DocumentModalsComponent | null>(() => cachedDocumentModals);

  // Idle alone can fire during the entrance hold. Wait for the wave to end,
  // but start immediately if someone opens a document sooner.
  useEffect(() => {
    const neededNow = activeDocument !== null || articleOpen;
    if (DocumentModals || !(neededNow || entranceSettled)) {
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
        .catch((error: unknown) => {
          if (!cancelled) {
            console.error("Could not load the document reader", error);
          }
        });
    };
    if (neededNow) {
      warm();
    } else {
      whenPageIdle().then(() => {
        if (!cancelled) {
          warm();
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [DocumentModals, activeDocument, articleOpen, entranceSettled]);
  return DocumentModals;
};
