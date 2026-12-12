"use no memo";

import { useMemo } from "react";
import type { CanvasSession } from "@/context/canvas-session";
import type { ArticleLocale, ArticleSource } from "@/types/article";

interface RootSessionInput {
  articleLocales: ReadonlyMap<string, ArticleLocale>;
  articleOpen: boolean;
  handleCanvasEntrance: CanvasSession["onCanvasEntrance"];
  handleItemOpened: CanvasSession["onItemOpened"];
  hasCanvas: boolean;
  isTimeMachineLanding: boolean;
  isTimeMachineReturning: boolean;
  mossHidesControls: boolean;
  mossPhase: "entering" | "open" | "exiting" | undefined;
  openArticle: CanvasSession["openArticle"];
  openItemId: CanvasSession["openItemId"];
  openMossWorld: CanvasSession["openMossWorld"];
  openTimeMachine: CanvasSession["openTimeMachine"];
  restoreArticleFocus: CanvasSession["restoreArticleFocus"];
  showCanvas: boolean;
  showMossWorld: boolean;
  showTimeMachine: boolean;
  source: ArticleSource | null;
  suppressArticleFocusRing: CanvasSession["suppressArticleFocusRing"];
}

export function useRootSession({
  articleLocales,
  articleOpen,
  handleCanvasEntrance,
  handleItemOpened,
  hasCanvas,
  isTimeMachineLanding,
  isTimeMachineReturning,
  mossHidesControls,
  mossPhase,
  openArticle,
  openItemId,
  openMossWorld,
  openTimeMachine,
  restoreArticleFocus,
  showCanvas,
  showMossWorld,
  showTimeMachine,
  source,
  suppressArticleFocusRing,
}: RootSessionInput) {
  return useMemo(
    () => ({
      articleLocales,
      articleOpen,
      articleSource: source,
      // The time machine and Moss World cover the canvas so it cannot be used.
      canvasVisible: showCanvas && !showTimeMachine && !showMossWorld,
      hasCanvas,
      mossWorldOpen: mossHidesControls,
      mossWorldPhase: showMossWorld ? (mossPhase ?? null) : null,
      onCanvasEntrance: handleCanvasEntrance,
      onItemOpened: handleItemOpened,
      openArticle,
      openItemId,
      openMossWorld,
      openTimeMachine,
      restoreArticleFocus,
      suppressArticleFocusRing,
      timeMachineOpen: showTimeMachine && !isTimeMachineLanding,
      timeMachineReturning: isTimeMachineReturning,
    }),
    [
      articleLocales,
      hasCanvas,
      handleCanvasEntrance,
      handleItemOpened,
      openItemId,
      articleOpen,
      source,
      openArticle,
      openMossWorld,
      openTimeMachine,
      showCanvas,
      showMossWorld,
      mossHidesControls,
      mossPhase,
      showTimeMachine,
      isTimeMachineLanding,
      isTimeMachineReturning,
      restoreArticleFocus,
      suppressArticleFocusRing,
    ]
  );
}
