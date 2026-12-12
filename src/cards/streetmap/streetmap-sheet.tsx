"use no memo";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { StreetmapCardContent } from "@/cards/registry";
import { mountSheet } from "./sheet-controller";
import { createSheetPanelRefs, SheetElements } from "./sheet-elements";

export { prefetchStreetmap } from "./sheet-tiles";

interface StreetmapSheetProps {
  compact: boolean;
  content: StreetmapCardContent;
  lampOn: boolean;
  onClosed: () => void;
  /** `CLOSE_HANDOFF_LEAD_S` before the close lands, to hand over to the cover. */
  onClosing: () => void;
  onReady: () => void;
  open: boolean;
  /** How the booklet lies on the desk (deg). */
  tilt: number;
}

/**
 * The street map unfolded: sixteen panels moved by the fold's matrices, a
 * shadow cast on the desk, and a live tiled map printed across the front
 * that drags and zooms once the sheet is open.
 */
export const StreetmapSheet = ({
  compact,
  content,
  lampOn,
  onClosed,
  onClosing,
  onReady,
  open,
  tilt,
}: StreetmapSheetProps) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLCanvasElement>(null);
  const [panelRefs] = useState(createSheetPanelRefs);
  // The imperative sheet: set up once mounted, driven by the props below.
  const controlsRef = useRef<{
    setLamp: (on: boolean) => void;
    setOpen: (open: boolean) => void;
  } | null>(null);
  const callbacksRef = useRef({ onClosed, onClosing, onReady });
  callbacksRef.current = { onClosed, onClosing, onReady };
  const initialRef = useRef({ compact, content, lampOn, open, tilt });

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const sheet = sheetRef.current;
    const shadow = shadowRef.current;
    if (!(stage && sheet && shadow)) {
      return;
    }
    const panels = panelRefs.map((refs) => ({
      back: refs.back.current,
      backShade: refs.backShade.current,
      front: refs.front.current,
      frontShade: refs.frontShade.current,
      panel: refs.panel.current,
    }));
    const controller = mountSheet({
      callbacks: callbacksRef,
      initial: initialRef.current,
      panels,
      shadow,
      sheet,
      stage,
    });
    if (!controller) {
      return;
    }
    controlsRef.current = controller.controls;
    return () => {
      controller.destroy();
      controlsRef.current = null;
    };
  }, [panelRefs]);

  useEffect(() => {
    controlsRef.current?.setOpen(open);
  }, [open]);
  useEffect(() => {
    controlsRef.current?.setLamp(lampOn);
  }, [lampOn]);

  return (
    <SheetElements
      panelRefs={panelRefs}
      shadowRef={shadowRef}
      sheetRef={sheetRef}
      stageRef={stageRef}
    />
  );
};
