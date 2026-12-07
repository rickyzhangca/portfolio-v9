import { useSyncExternalStore } from "react";

/**
 * Lit folders still building their WebGPU surface, plus the other lit
 * surfaces that ask to hold the first view (`holdsEntrance` on
 * `runLitSurface`: the MacBook, ID-9, the car, the street map; the swag bag
 * holds it itself). The first view waits for them (within the entrance's
 * cap): a folder that turned from its CSS look to frosted glass after the
 * cards had risen read as a flash, and the night's objects dimmed in view.
 */
let pending = 0;
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

/** Marks one folder as building; call the returned function once, when it is ready or gives up. */
export const holdFolderReadiness = () => {
  pending += 1;
  notify();
  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }
    isReleased = true;
    pending -= 1;
    notify();
  };
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getPending = () => pending;
const getServerPending = () => 0;

/** How many lit folders are still building their surface. */
export const usePendingLitFolders = () =>
  useSyncExternalStore(subscribe, getPending, getServerPending);
