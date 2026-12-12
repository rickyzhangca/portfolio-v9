import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { FunProjectKeycap } from "@/cards/registry";
import type { IconLiftEffect } from "@/lib/magnetic-lift";

export interface KeycapRunInput {
  canvas: HTMLCanvasElement;
  caps: readonly FunProjectKeycap[];
  element: HTMLElement;
  liftsRef: MutableRefObject<ReadonlyMap<number, IconLiftEffect>>;
  onReadyRef: MutableRefObject<() => void>;
  popAtRef: MutableRefObject<(index: number) => number>;
  pressedIndexRef: MutableRefObject<number | null>;
  renderRestNowRef: MutableRefObject<(() => void) | null>;
  resetPendingRef: MutableRefObject<boolean>;
  setReady: Dispatch<SetStateAction<boolean>>;
}
