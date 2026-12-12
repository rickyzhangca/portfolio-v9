import {
  buildLiveSignature,
  readCoverOpen,
  readLiveCardElements,
  readLiveCardInverseMatrices,
} from "./folder-renderer-cards";
import { MAX_LIVE_CARDS } from "./folder-renderer-constants";

export const createLiveCardTracker = ({
  coverRepulsionEl,
  isTransmissive,
  size,
  stackRootEl,
}: {
  coverRepulsionEl: HTMLElement | null;
  isTransmissive: boolean;
  size: { height: number; width: number };
  stackRootEl: HTMLElement | null;
}) => {
  const liveMatrices = new Float32Array(MAX_LIVE_CARDS * 8);
  let liveCount = 0;
  let lastCardSignature = "";

  const syncLiveCards = (): boolean => {
    if (!isTransmissive) {
      return false;
    }
    const cards = readLiveCardElements(stackRootEl);
    const sig = buildLiveSignature(
      cards,
      coverRepulsionEl,
      readCoverOpen(stackRootEl)
    );
    if (sig === lastCardSignature) {
      return false;
    }
    const result = readLiveCardInverseMatrices(
      stackRootEl,
      coverRepulsionEl,
      size,
      liveMatrices
    );
    liveCount = result.count;
    lastCardSignature = result.signature;
    return true;
  };

  // Seed initial live matrices immediately at attach time.
  if (isTransmissive) {
    const initial = readLiveCardInverseMatrices(
      stackRootEl,
      coverRepulsionEl,
      size,
      liveMatrices
    );
    liveCount = initial.count;
    lastCardSignature = initial.signature;
  }

  return { getLiveCount: () => liveCount, liveMatrices, syncLiveCards };
};
