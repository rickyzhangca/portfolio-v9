import { AboutModal } from "@/components/about/about-modal";
import { ArticleModal } from "@/components/articles/article-modal";
import { ResumeModal } from "@/components/resume/resume-modal";
import type { ActiveDocument } from "@/hooks/use-canvas-interactions";
import { getDocumentLayoutId } from "@/lib/document-motion";
import type { CanvasItem } from "@/types/canvas";

export interface DocumentModalsProps {
  activeDocument: ActiveDocument;
  activeItem?: CanvasItem;
  onClose: () => void;
}

/**
 * Lazy-loaded document reader modals (`Resume`, `About`, `Article`). Kept out
 * of the canvas's static import graph so `@base-ui/react/dialog` and
 * `ReaderShell` stay off the first-view JS budget, then prewarmed during idle
 * so shared-layout transitions mount synchronously with zero Suspense delay.
 */
export const DocumentModals = ({
  activeDocument,
  activeItem,
  onClose,
}: DocumentModalsProps) => (
  <>
    <ResumeModal
      data={
        activeItem?.kind === "single" && activeItem.card.kind === "resume"
          ? activeItem.card.content
          : undefined
      }
      isOpen={activeDocument?.kind === "resume"}
      layoutId={
        activeDocument?.kind === "resume"
          ? getDocumentLayoutId(activeDocument.itemId, activeDocument.cardId)
          : undefined
      }
      onClose={onClose}
    />
    <AboutModal
      isOpen={activeDocument?.kind === "about"}
      layoutId={
        activeDocument?.kind === "about"
          ? getDocumentLayoutId(activeDocument.itemId, activeDocument.cardId)
          : undefined
      }
      onClose={onClose}
    />
    <ArticleModal />
  </>
);
