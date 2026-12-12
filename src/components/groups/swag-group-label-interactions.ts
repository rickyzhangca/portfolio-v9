"use no memo";

import {
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useRef,
  useState,
} from "react";
import type { Position, SwagItem } from "@/types/canvas";

const TOUCH_TAP_SLOP_PX = 10;

interface ActiveSwagLabel {
  anchor: HTMLButtonElement;
  pointer: Position | null;
  swag: SwagItem;
}

export function useSwagLabelInteractions(
  isExpanded: boolean,
  swags: readonly SwagItem[]
) {
  const [activeLabel, setActiveLabel] = useState<ActiveSwagLabel | null>(null);
  if (!isExpanded && activeLabel !== null) {
    setActiveLabel(null);
  }
  const isTouchPressRef = useRef(false);
  const touchOriginRef = useRef<Position | null>(null);
  const ignoreNextClickButtonRef = useRef<HTMLButtonElement | null>(null);
  const getSwagFromButton = useCallback(
    (button: HTMLButtonElement): SwagItem | null => {
      const rawIndex =
        button.closest<HTMLElement>("[data-swag-index]")?.dataset.swagIndex;
      if (rawIndex === undefined) {
        return null;
      }
      const parsed = Number(rawIndex);
      if (!Number.isInteger(parsed)) {
        return null;
      }
      return swags[parsed] ?? null;
    },
    [swags]
  );
  const handleCloseLabel = useCallback(() => {
    setActiveLabel(null);
  }, []);
  const handleLabelPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!isExpanded || event.pointerType !== "mouse") {
        return;
      }
      const button = event.currentTarget;
      const swag = getSwagFromButton(button);
      if (swag) {
        setActiveLabel({
          anchor: button,
          pointer: { x: event.clientX, y: event.clientY },
          swag,
        });
      }
    },
    [getSwagFromButton, isExpanded]
  );
  const handleLabelPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const button = event.currentTarget;
      setActiveLabel((current) =>
        current?.anchor === button ? null : current
      );
    },
    []
  );
  const handleLabelFocus = useCallback(
    (event: ReactFocusEvent<HTMLButtonElement>) => {
      const button = event.currentTarget;
      if (
        !isExpanded ||
        isTouchPressRef.current ||
        ignoreNextClickButtonRef.current === button
      ) {
        return;
      }
      const swag = getSwagFromButton(button);
      if (swag) {
        setActiveLabel({ anchor: button, pointer: null, swag });
      }
    },
    [getSwagFromButton, isExpanded]
  );
  const handleLabelBlur = useCallback(
    (event: ReactFocusEvent<HTMLButtonElement>) => {
      const button = event.currentTarget;
      setActiveLabel((current) =>
        current?.anchor === button ? null : current
      );
    },
    []
  );
  const handleLabelPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      ignoreNextClickButtonRef.current = null;
      if (event.pointerType === "mouse") {
        isTouchPressRef.current = false;
        touchOriginRef.current = null;
      } else {
        isTouchPressRef.current = true;
        touchOriginRef.current = { x: event.clientX, y: event.clientY };
      }
    },
    []
  );
  const handleLabelPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") {
        return;
      }
      const origin = touchOriginRef.current;
      isTouchPressRef.current = false;
      touchOriginRef.current = null;
      if (
        origin &&
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >
          TOUCH_TAP_SLOP_PX
      ) {
        return;
      }
      if (!isExpanded) {
        return;
      }
      const button = event.currentTarget;
      const swag = getSwagFromButton(button);
      if (!swag) {
        return;
      }
      ignoreNextClickButtonRef.current = button;
      setActiveLabel((current) =>
        current?.anchor === button
          ? null
          : { anchor: button, pointer: null, swag }
      );
    },
    [getSwagFromButton, isExpanded]
  );
  const handleLabelPointerCancel = useCallback(() => {
    isTouchPressRef.current = false;
    touchOriginRef.current = null;
  }, []);
  const handleLabelClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (ignoreNextClickButtonRef.current === event.currentTarget) {
        ignoreNextClickButtonRef.current = null;
        return;
      }
      ignoreNextClickButtonRef.current = null;
      setActiveLabel(null);
    },
    []
  );
  const handleLabelKeyDown = useCallback(() => {
    ignoreNextClickButtonRef.current = null;
  }, []);
  return {
    activeLabel,
    handleCloseLabel,
    handlers: {
      onBlur: handleLabelBlur,
      onClick: handleLabelClick,
      onFocus: handleLabelFocus,
      onKeyDown: handleLabelKeyDown,
      onPointerCancel: handleLabelPointerCancel,
      onPointerDown: handleLabelPointerDown,
      onPointerEnter: handleLabelPointerEnter,
      onPointerLeave: handleLabelPointerLeave,
      onPointerUp: handleLabelPointerUp,
    },
  };
}
