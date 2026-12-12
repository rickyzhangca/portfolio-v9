import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { vi } from "vitest";
import { resumeData } from "@/cards/resume/resume-data";
import { AboutModal } from "@/components/about/about-modal";
import { ReaderShell } from "@/components/documents/reader-shell";
import { ResumeModal } from "@/components/resume/resume-modal";
import { useModalAccessibility } from "@/components/use-modal-accessibility";

export const ModalPair = () => {
  const [isAboutOpen, setIsAboutOpen] = useState(true);
  const [isResumeOpen, setIsResumeOpen] = useState(true);
  const closeAbout = useCallback(() => setIsAboutOpen(false), []);
  const closeResume = useCallback(() => setIsResumeOpen(false), []);

  return (
    <ReaderShell isOpen={isAboutOpen} onClose={closeAbout} title="About Ricky">
      <ResumeModal
        data={resumeData}
        isOpen={isResumeOpen}
        onClose={closeResume}
      />
    </ReaderShell>
  );
};

export const renderOpenModal = (
  name: "About" | "Resume",
  onClose: () => void
) => {
  if (name === "About") {
    return <AboutModal isOpen onClose={onClose} />;
  }

  return <ResumeModal data={resumeData} isOpen onClose={onClose} />;
};
export const dialogName = (name: "About" | "Resume") =>
  name === "About" ? "About Ricky" : "Ricky Zhang’s resume";

export const PortalDialog = () => {
  const dialogRef = useModalAccessibility();
  const portalRoot = document.querySelector<HTMLElement>("#modal-portal-root");

  if (!portalRoot) {
    return null;
  }

  return createPortal(
    <div aria-label="Portal dialog" ref={dialogRef} role="dialog" tabIndex={-1}>
      Dialog content
    </div>,
    portalRoot
  );
};

export const mockLayout = () => {
  const rect = new DOMRect(0, 0, 240, 360);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    rect
  );
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => ({
    0: rect,
    item: () => rect,
    length: 1,
    [Symbol.iterator]: () => [rect][Symbol.iterator](),
  }));
};
