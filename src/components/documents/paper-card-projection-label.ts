import { cancelFrame, frame } from "framer-motion";
import { useCallback, useEffect, useRef } from "react";

export function usePaperLabelCorrection() {
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const correctLabelRef = useRef<(() => void) | null>(null);
  const stopCorrectingLabel = useCallback(() => {
    if (correctLabelRef.current) {
      cancelFrame(correctLabelRef.current);
      correctLabelRef.current = null;
    }
    if (labelRef.current) {
      labelRef.current.style.transform = "";
    }
  }, []);
  const startCorrectingLabel = useCallback(() => {
    stopCorrectingLabel();
    // Runs after Motion has written the paper's transform for this frame.
    // Both boxes share the canvas transform, so their ratio is the paper's own
    // layout scale, which the label undoes from the paper's top-left corner.
    const correct = () => {
      const labelElement = labelRef.current;
      const card = frameRef.current?.getBoundingClientRect();
      const paper = surfaceRef.current?.getBoundingClientRect();
      if (!(labelElement && card && paper?.width && paper.height)) {
        return;
      }
      labelElement.style.transform = `scale(${card.width / paper.width}, ${card.height / paper.height})`;
    };
    correctLabelRef.current = correct;
    frame.postRender(correct, true);
  }, [stopCorrectingLabel]);
  useEffect(() => stopCorrectingLabel, [stopCorrectingLabel]);
  return {
    frameRef,
    labelRef,
    startCorrectingLabel,
    stopCorrectingLabel,
    surfaceRef,
  };
}
