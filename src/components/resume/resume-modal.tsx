import { FileIcon } from "@phosphor-icons/react";
import { useCallback } from "react";
import type { ResumeData } from "@/cards/registry";
import { RESUME_CARD_SIZE } from "@/cards/resume/resume-data";
import { ReaderShell } from "@/components/documents/reader-shell";
import {
  READER_ACTION_BUTTON_CLASS,
  READER_GLASS_MATERIAL,
} from "@/components/documents/reader-toolbar";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { AnalyticsEvents, track } from "@/lib/analytics";
import { SPRING_PRESETS } from "@/lib/animation";
import { getDocumentContentLayoutId } from "@/lib/document-motion";
import { ResumeSheet } from "./resume-sheet";

interface ResumeModalProps {
  data?: ResumeData;
  isOpen: boolean;
  layoutId?: string;
  onClose: () => void;
}

export function ResumeModal({
  isOpen,
  onClose,
  layoutId = "resume-card",
  data,
}: ResumeModalProps) {
  const close = useCallback(
    (method: "button" | "keyboard" | "outside_click" = "button") => {
      track(AnalyticsEvents.MODAL_CLOSE, {
        close_method: method,
        modal_type: "resume",
      });
      onClose();
    },
    [onClose]
  );
  return (
    <ReaderShell
      actions={
        <GlassButton
          asChild
          className={READER_ACTION_BUTTON_CLASS}
          material={READER_GLASS_MATERIAL}
        >
          <a download="RickyZhang_Resume.pdf" href="/RickyZhang_Resume.pdf">
            <FileIcon weight="bold" />
            Download PDF
          </a>
        </GlassButton>
      }
      backdropExitDelay={0.2}
      backdropTransition={SPRING_PRESETS.smooth}
      clipDuringLayout
      contentLayoutId={getDocumentContentLayoutId(layoutId)}
      isOpen={isOpen}
      layoutId={layoutId}
      onClose={close}
      paperAspectRatio={RESUME_CARD_SIZE.width / RESUME_CARD_SIZE.height}
      title="Ricky Zhang’s resume"
    >
      <ResumeSheet data={data} interactive />
    </ReaderShell>
  );
}
