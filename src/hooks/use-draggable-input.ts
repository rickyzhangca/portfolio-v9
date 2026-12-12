export type DragInput =
  | { type: "mouse" }
  | { type: "touch"; identifier: number };

export const getTouchById = (touches: TouchList, identifier: number) =>
  Array.from(touches).find((touch) => touch.identifier === identifier);

export const isTouchEvent = (
  event: MouseEvent | TouchEvent
): event is TouchEvent => "touches" in event;

/** The input kind and pointer position a press starts a drag from, if any. */
export const getDragStart = (
  event: React.MouseEvent | React.TouchEvent
): { input: DragInput; clientX: number; clientY: number } | null => {
  if ("touches" in event) {
    const touch = event.changedTouches[0] ?? event.touches[0];
    if (!touch) {
      return null;
    }
    const { clientX, clientY } = touch;
    return {
      input: { type: "touch", identifier: touch.identifier },
      clientX,
      clientY,
    };
  }
  if (event.button !== 0) {
    return null;
  }
  const { clientX, clientY } = event;
  return { input: { type: "mouse" }, clientX, clientY };
};

/** The pointer position of the dragging input in a move event, if present. */
export const getDragPoint = (
  event: MouseEvent | TouchEvent,
  input: DragInput
): { clientX: number; clientY: number } | null => {
  if (input.type === "touch") {
    if (!isTouchEvent(event)) {
      return null;
    }
    const touch = getTouchById(event.touches, input.identifier);
    if (!touch) {
      return null;
    }
    const { clientX, clientY } = touch;
    return { clientX, clientY };
  }
  if (isTouchEvent(event)) {
    return null;
  }
  const { clientX, clientY } = event;
  return { clientX, clientY };
};

/** True when a touchend/touchcancel concerns some other finger than the drag's. */
export const isOtherTouchEnding = (event: TouchEvent, identifier: number) => {
  const changedTouches = Array.from(event.changedTouches);
  const endedActiveTouch = changedTouches.some(
    (touch) => touch.identifier === identifier
  );
  return (
    (changedTouches.length > 0 && !endedActiveTouch) ||
    (changedTouches.length === 0 && event.touches.length > 0)
  );
};
