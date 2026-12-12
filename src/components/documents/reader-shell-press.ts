import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useRef,
} from "react";

export function useReaderBackgroundPress(
  contentRef: RefObject<HTMLDivElement | null>,
  isPresent: boolean,
  beginClose: (method: "button" | "keyboard" | "outside_click") => void
) {
  const backgroundPressRef = useRef<{ x: number; y: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  const handleBackgroundPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      backgroundPressRef.current =
        event.button === 0 &&
        (event.target === event.currentTarget ||
          event.target === contentRef.current)
          ? { x: event.clientX, y: event.clientY }
          : null;
    },
    []
  );
  const cancelBackgroundPress = useCallback(() => {
    backgroundPressRef.current = null;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  const trackBackgroundPress = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const press = backgroundPressRef.current;
      if (
        press &&
        ((event.target !== event.currentTarget &&
          event.target !== contentRef.current) ||
          Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6)
      ) {
        backgroundPressRef.current = null;
      }
    },
    []
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: the refs passed in are stable objects, read only inside the callback
  const handleBackgroundClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const press = backgroundPressRef.current;
      backgroundPressRef.current = null;
      const isBackdropTarget =
        event.target === event.currentTarget ||
        event.target === contentRef.current;
      if (
        isPresent &&
        isBackdropTarget &&
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6
      ) {
        beginClose("outside_click");
      }
    },
    [beginClose, isPresent]
  );
  return {
    cancelBackgroundPress,
    handleBackgroundClick,
    handleBackgroundPointerDown,
    trackBackgroundPress,
  };
}
