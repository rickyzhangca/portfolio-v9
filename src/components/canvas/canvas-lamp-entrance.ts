"use no memo";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  hideLampScene,
  holdLampShadows,
  setLightingMode,
} from "@/components/lighting/desk-lamp";
import { usePendingLitFolders } from "@/components/lighting/folder-readiness";
import { useCanvasEntrance } from "@/hooks/use-canvas-entrance";
import { useSystemColorScheme } from "@/hooks/use-color-scheme";
import {
  useDefaultDeskLamp,
  useDeskLampProbe,
} from "@/hooks/use-default-desk-lamp";
import { ENTRANCE_DURATION_MS, getEntranceDelays } from "@/lib/canvas-entrance";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { LightingMode } from "@/lib/lamp-config";
import type { CanvasItem } from "@/types/canvas";

interface CanvasLampEntranceOptions {
  baselineItems: CanvasItem[];
  containerRef: Parameters<typeof useCanvasEntrance>[0];
  isLampOn: boolean;
  layout: CanvasLayout;
  lightingMode: LightingMode;
  onCanvasEntrance?: () => void;
}

/** The scene's entrance, held for the lamp, and the lamp's own start-up. */
export const useCanvasLampEntrance = ({
  baselineItems,
  containerRef,
  isLampOn,
  layout,
  lightingMode,
  onCanvasEntrance,
}: CanvasLampEntranceOptions) => {
  const [entranceDelays] = useState(() => getEntranceDelays(baselineItems));
  // Phones have no controls to switch the lamp off, so it starts off there.
  const lampProbe = useDeskLampProbe(!layout.compact);
  // Only read while the scene waits; a lamp switched on later casts its
  // shadows as the room dims.
  const [haveLampShadowsCast, setLampShadowsCast] = useState(false);
  const handleLampShadowsCast = useCallback(() => setLampShadowsCast(true), []);
  const shadowHostRef = useRef<HTMLDivElement | null>(null);
  // A lamp coming on holds the first view until it has cast its shadows, so
  // they rise with the cards instead of appearing once they have settled.
  // Lit folders hold it too: turning from their CSS look to frosted glass
  // after the wave read as a flash of the folders alone.
  const pendingLitFolders = usePendingLitFolders();
  const isLampComing =
    lampProbe === "pending" ||
    ((lampProbe === "found" || isLampOn) && !haveLampShadowsCast) ||
    (isLampOn && pendingLitFolders > 0);
  const entrance = useCanvasEntrance(
    containerRef,
    ENTRANCE_DURATION_MS,
    isLampComing
  );
  useDefaultDeskLamp(lampProbe, entrance);
  useSystemColorScheme();
  useLayoutEffect(() => {
    if (lightingMode !== "off") {
      setLightingMode(lightingMode);
    }
  }, [lightingMode]);
  useLayoutEffect(() => {
    hideLampScene(entrance === "waiting");
    holdLampShadows(entrance === "playing");
    return () => {
      hideLampScene(false);
      holdLampShadows(false);
    };
  }, [entrance]);
  useEffect(() => {
    if (entrance !== "waiting") {
      onCanvasEntrance?.();
    }
  }, [entrance, onCanvasEntrance]);
  return { entrance, entranceDelays, handleLampShadowsCast, shadowHostRef };
};
