"use no memo";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getLoadedMossWorld,
  loadMossWorld,
} from "@/components/moss-world/load-moss-world";

export type MossWorldComponent = Awaited<
  ReturnType<typeof loadMossWorld>
>["MossWorld"];

export function useRootMossWorld() {
  const [mossWorldState, setMossWorldState] = useState<{
    initialIndex: number;
    phase: "entering" | "open" | "exiting";
  } | null>(null);
  const [MossWorld, setMossWorld] = useState<MossWorldComponent | null>(null);
  const mossTriggerRef = useRef<HTMLElement | null>(null);
  const mossOpeningRef = useRef<boolean>(false);

  const openMossWorld = useCallback(
    (
      projectIndex: number,
      _origin: { x: number; y: number },
      _keycapRect: DOMRect | null,
      trigger: HTMLElement
    ) => {
      const loaded = getLoadedMossWorld();
      if (loaded) {
        mossTriggerRef.current = trigger;
        setMossWorld(() => loaded.MossWorld);
        setMossWorldState({
          initialIndex: projectIndex,
          phase: "entering",
        });
        return;
      }
      if (mossOpeningRef.current) {
        return;
      }
      mossOpeningRef.current = true;
      loadMossWorld()
        .then((worldModule) => {
          mossOpeningRef.current = false;
          mossTriggerRef.current = trigger;
          setMossWorld(() => worldModule.MossWorld);
          setMossWorldState({
            initialIndex: projectIndex,
            phase: "entering",
          });
        })
        .catch(() => {
          mossOpeningRef.current = false;
        });
    },
    []
  );

  const handleMossAscentComplete = useCallback(() => {
    setMossWorldState((prev) =>
      prev && prev.phase === "entering" ? { ...prev, phase: "open" } : prev
    );
  }, []);

  const handleMossDescentStart = useCallback(() => {
    setMossWorldState((prev) => (prev ? { ...prev, phase: "exiting" } : null));
  }, []);

  const handleMossRequestClose = useCallback(
    (
      beforeScreen: TexImageSource | null,
      _origin: { x: number; y: number }
    ) => {
      if (
        typeof ImageBitmap !== "undefined" &&
        beforeScreen instanceof ImageBitmap
      ) {
        beforeScreen.close();
      }
      setMossWorldState(null);
    },
    []
  );

  useEffect(() => {
    if (mossWorldState !== null) {
      return;
    }
    const trigger = mossTriggerRef.current;
    mossTriggerRef.current = null;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }, [mossWorldState]);

  return {
    MossWorld,
    handleMossAscentComplete,
    handleMossDescentStart,
    handleMossRequestClose,
    mossWorldState,
    openMossWorld,
  };
}
