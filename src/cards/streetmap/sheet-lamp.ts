import { getLampConfig, subscribeLamp } from "@/components/lighting/desk-lamp";
import type { Vec3 } from "@/lib/map-fold";

export const createSheetLamp = (
  stage: HTMLDivElement,
  cameraScale: number,
  markPose: () => void
) => {
  let on = false;
  const lamp = { x: 0, y: 0 };
  let unsubscribe: (() => void) | null = null;
  return {
    destroy: () => unsubscribe?.(),
    getLight: (): Vec3 | null => {
      if (!on) {
        return null;
      }
      const rect = stage.getBoundingClientRect();
      return [
        (lamp.x - (rect.left + rect.width / 2)) / cameraScale,
        (lamp.y - (rect.top + rect.height / 2)) / cameraScale,
        Math.max(620, getLampConfig().heightPx / cameraScale),
      ];
    },
    isOn: () => on,
    set: (next: boolean) => {
      on = next;
      unsubscribe?.();
      unsubscribe = null;
      if (on) {
        unsubscribe = subscribeLamp((position) => {
          if (Math.hypot(position.x - lamp.x, position.y - lamp.y) > 0.5) {
            lamp.x = position.x;
            lamp.y = position.y;
            markPose();
          }
        });
      }
      markPose();
    },
  };
};
