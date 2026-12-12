import type { BagSimulation } from "@/lib/swag-bag";
import { BAG_WIDTH } from "@/lib/swag-bag";
import {
  ACCELERATION_SMOOTHING,
  DRAG_TAIL_MS,
  mix,
} from "./swag-bag-controller-config";

interface BagPointerOptions {
  measure: () => { rect: DOMRect; scale: number };
  reducedMotion: boolean;
  root: HTMLElement;
  simulation: BagSimulation;
  wake: () => void;
}

/**
 * The pointer's press on the bag, and the bag's own acceleration on the desk
 * while it is dragged or springs home.
 */
export const createBagPointer = ({
  measure,
  reducedMotion,
  root,
  simulation,
  wake,
}: BagPointerOptions) => {
  let isPressed = false;
  let pointer: { x: number; y: number } | null = null;
  let dragUntil = 0;
  let lastWorld: { x: number; y: number } | null = null;
  let lastVelocity = { x: 0, y: 0 };
  let acceleration = { x: 0, y: 0 };
  const world =
    root.closest<HTMLElement>(".react-transform-component") ??
    root.ownerDocument.body;

  /** The bag's own acceleration on the desk while it is dragged or springs home. */
  const sampleDrag = (time: number, dt: number) => {
    if (time > dragUntil) {
      lastWorld = null;
      return;
    }
    const rect = root.getBoundingClientRect();
    const worldRect = world.getBoundingClientRect();
    const scale = rect.width > 0 ? rect.width / BAG_WIDTH : 1;
    const position = {
      x: (rect.left - worldRect.left) / scale,
      y: (rect.top - worldRect.top) / scale,
    };
    if (lastWorld && dt > 0) {
      const velocity = {
        x: (position.x - lastWorld.x) / dt,
        y: (position.y - lastWorld.y) / dt,
      };
      acceleration = {
        x: mix(
          acceleration.x,
          (velocity.x - lastVelocity.x) / dt,
          ACCELERATION_SMOOTHING
        ),
        y: mix(
          acceleration.y,
          (velocity.y - lastVelocity.y) / dt,
          ACCELERATION_SMOOTHING
        ),
      };
      lastVelocity = velocity;
      simulation.setAcceleration(acceleration.x, acceleration.y);
    } else {
      lastVelocity = { x: 0, y: 0 };
      acceleration = { x: 0, y: 0 };
    }
    lastWorld = position;
  };

  const toLocal = (event: PointerEvent) => {
    const { rect, scale } = measure();
    return {
      x: (event.clientX - rect.left) / scale,
      y: (event.clientY - rect.top) / scale,
    };
  };

  // Only a press dents the film: a hovering pointer leaves the bag alone,
  // and the pressed fingertip follows the pointer while it is held.
  const fingerTarget = () => (isPressed && !reducedMotion ? 1 : 0);

  const handlePointerMove = (event: PointerEvent) => {
    if (!isPressed) {
      return;
    }
    pointer = toLocal(event);
    simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    wake();
  };

  const handlePointerDown = (event: PointerEvent) => {
    isPressed = true;
    pointer = toLocal(event);
    simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    dragUntil = Number.POSITIVE_INFINITY;
    lastWorld = null;
    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handlePointerUp, true);
    window.addEventListener("pointercancel", handlePointerUp, true);
    wake();
  };

  function handlePointerUp() {
    isPressed = false;
    window.removeEventListener("pointermove", handlePointerMove, true);
    window.removeEventListener("pointerup", handlePointerUp, true);
    window.removeEventListener("pointercancel", handlePointerUp, true);
    dragUntil = performance.now() + DRAG_TAIL_MS;
    if (pointer) {
      simulation.setFinger(pointer.x, pointer.y, fingerTarget());
    }
    wake();
  }

  root.addEventListener("pointerdown", handlePointerDown);

  return {
    destroy: () => {
      root.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove, true);
      window.removeEventListener("pointerup", handlePointerUp, true);
      window.removeEventListener("pointercancel", handlePointerUp, true);
    },
    isDragging: (time: number) => time < dragUntil,
    sampleDrag,
  };
};
