"use no memo";

import { useEffect, useMemo, useState } from "react";
import { whenPageIdle } from "@/hooks/page-idle";
import type { SwagLayout } from "@/lib/canvas-layout";
import { getSwagPosition } from "@/lib/card-layout";
import type { FanConfig } from "@/lib/fan";
import type { SwagPhysicsOffset } from "@/lib/swag-physics";
import type { SwagPhysicsWorkerResponse } from "@/lib/swag-physics.worker";

interface RelaxationOptions {
  coverWidth: number;
  fanConfig: FanConfig;
  isDesktop: boolean;
  isExpanded: boolean;
  swagCount: number;
  swagLayout: SwagLayout;
}

export function useSwagRelaxation({
  coverWidth,
  fanConfig,
  isDesktop,
  isExpanded,
  swagCount,
  swagLayout,
}: RelaxationOptions) {
  const [physicsReady, setPhysicsReady] = useState(isExpanded && isDesktop);
  if (isExpanded && isDesktop && !physicsReady) {
    setPhysicsReady(true);
  }
  useEffect(() => {
    if (!isDesktop || physicsReady) {
      return;
    }
    let active = true;
    whenPageIdle().then(() => {
      if (active) {
        setPhysicsReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isDesktop, physicsReady]);

  const physicsKey = [
    swagCount,
    coverWidth,
    fanConfig.arcStepPx,
    fanConfig.expandGapPx,
    fanConfig.expandRowGapPx,
    fanConfig.rotateStepDeg,
    swagLayout.columns,
    swagLayout.expandedScale,
    swagLayout.imageHeight,
    swagLayout.itemSize,
  ].join(":");
  const [relaxedState, setRelaxedState] = useState<{
    key: string;
    offsets: readonly SwagPhysicsOffset[];
  } | null>(null);

  useEffect(() => {
    if (
      !(physicsReady && isDesktop) ||
      swagCount <= 1 ||
      typeof Worker === "undefined"
    ) {
      return;
    }
    let active = true;
    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("../../lib/swag-physics.worker.ts", import.meta.url),
        { type: "module" }
      );
    } catch {
      return;
    }
    const terminateWorker = () => {
      worker?.terminate();
      worker = null;
    };
    worker.onmessage = (event: MessageEvent<SwagPhysicsWorkerResponse>) => {
      if (active && Array.isArray(event.data?.offsets)) {
        setRelaxedState({ key: physicsKey, offsets: event.data.offsets });
      }
      terminateWorker();
    };
    worker.onerror = () => {
      terminateWorker();
    };
    worker.postMessage({
      count: swagCount,
      coverWidth,
      fanConfig,
      swagLayout,
    });
    return () => {
      active = false;
      terminateWorker();
    };
  }, [
    coverWidth,
    fanConfig,
    isDesktop,
    physicsKey,
    physicsReady,
    swagCount,
    swagLayout,
  ]);

  // Freeze relaxation on opening so a late worker result cannot shift stickers.
  const [openRelaxedSnapshot, setOpenRelaxedSnapshot] = useState<{
    key: string;
    offsets: readonly SwagPhysicsOffset[] | null;
  } | null>(() =>
    isExpanded && isDesktop ? { key: physicsKey, offsets: null } : null
  );
  const [snapshotForExpanded, setSnapshotForExpanded] = useState(isExpanded);
  if (snapshotForExpanded !== isExpanded) {
    setSnapshotForExpanded(isExpanded);
    if (isExpanded && isDesktop) {
      setOpenRelaxedSnapshot({
        key: physicsKey,
        offsets: relaxedState?.key === physicsKey ? relaxedState.offsets : null,
      });
    } else {
      setOpenRelaxedSnapshot(null);
    }
  }
  const activeRelaxedOffsets = (() => {
    if (!isDesktop) {
      return null;
    }
    if (isExpanded && openRelaxedSnapshot?.key === physicsKey) {
      return openRelaxedSnapshot.offsets;
    }
    return relaxedState?.key === physicsKey ? relaxedState.offsets : null;
  })();

  const expandedPositions = useMemo(() => {
    const positions: Array<{ rotate: number; x: number; y: number }> = [];
    for (let index = 0; index < swagCount; index += 1) {
      const base = getSwagPosition(index, coverWidth, fanConfig, swagLayout);
      const relaxed = activeRelaxedOffsets?.[index];
      positions.push(
        relaxed
          ? {
              rotate: base.rotate + relaxed.dRotate,
              x: base.x + relaxed.dx,
              y: base.y + relaxed.dy,
            }
          : base
      );
    }
    return positions;
  }, [activeRelaxedOffsets, coverWidth, fanConfig, swagCount, swagLayout]);
  return { expandedPositions, physicsReady };
}
