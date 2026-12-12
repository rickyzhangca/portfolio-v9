"use no memo";

import { useAtomValue } from "jotai";
import { type RefObject, useCallback, useEffect, useState } from "react";
import { startLampSheen } from "@/components/lighting/lamp-sheen";
import { deskLampAtom } from "@/context/atoms";

export const useKeycapLit = (cardRef: RefObject<HTMLDivElement | null>) => {
  const isLampOn = useAtomValue(deskLampAtom);
  const [isLitReady, setLitReady] = useState(false);
  const isLit = isLampOn && isLitReady;
  const handleLitReady = useCallback(() => setLitReady(true), []);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

  useEffect(() => {
    const card = cardRef.current;
    if (!(isLampOn && card) || isLit) {
      return;
    }
    return startLampSheen(card);
  }, [cardRef, isLampOn, isLit]);

  return { handleLitReady, isLampOn, isLit };
};
