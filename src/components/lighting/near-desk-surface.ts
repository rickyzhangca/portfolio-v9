import {
  getFrameTransformCache,
  isLampSceneHidden,
  subscribeLamp,
} from "./desk-lamp";
import { isLampVisible, screenBounds } from "./lamp-shadows";
import { runLitSurface } from "./lit-surface";
import type { LitSurfaceOptions } from "./lit-surface-types";

// Screen pixels of lead time for a pan, beyond the smaller shadow margin.
const WARM_MARGIN = 480;
type PendingSurface = () => (() => void) | undefined;
const pending = new Set<PendingSurface>();
let unsubscribe: (() => void) | undefined;

const remove = (check: PendingSurface) => {
  pending.delete(check);
  if (pending.size === 0) {
    unsubscribe?.();
    unsubscribe = undefined;
  }
};

const observe = (check: PendingSurface) => {
  pending.add(check);
  unsubscribe ??= subscribeLamp(() => {
    const starts: (() => void)[] = [];
    for (const candidate of pending) {
      const start = candidate();
      if (start) {
        starts.push(start);
      }
    }
    return starts.length > 0
      ? () => {
          for (const start of starts) {
            start();
          }
        }
      : undefined;
  }, "early");
};

/** Pan-aware, including the area clipped by the canvas's overflow. */
export const runNearDeskSurface = <Surface extends { destroy: () => void }>(
  options: LitSurfaceOptions<Surface>
) => {
  const { element, holdsEntrance } = options;
  const checkBounds = (rect: DOMRect): (() => () => void) | undefined => {
    const visible = isLampVisible(rect, 0);
    if (visible || (!isLampSceneHidden() && isLampVisible(rect, WARM_MARGIN))) {
      return () =>
        runLitSurface({
          ...options,
          holdsEntrance: holdsEntrance && visible && isLampSceneHidden(),
        });
    }
    return undefined;
  };
  const initial = checkBounds(element.getBoundingClientRect());
  if (initial) {
    return initial();
  }

  let stop: (() => void) | undefined;
  const check: PendingSurface = () => {
    const start = checkBounds(screenBounds(element, getFrameTransformCache()));
    return start
      ? () => {
          if (pending.has(check)) {
            remove(check);
            stop = start();
          }
        }
      : undefined;
  };
  observe(check);
  return () => {
    remove(check);
    stop?.();
  };
};
