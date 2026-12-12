import {
  type FocusEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Id1CardContent } from "@/cards/registry";
import { AnalyticsEvents, track } from "@/lib/analytics";
import {
  getId1Readout,
  ID1_COPIED_MS,
  ID1_MIN_PRESS_MS,
  type Id1Control,
  type Id1Notice,
} from "@/lib/id1";
import { isFocusVisible } from "./id1-card-styles";

export type Id1ControlProps = ReturnType<
  ReturnType<typeof useId1Controls>["controlProps"]
>;

export function useId1Controls(content: Id1CardContent) {
  const [hovered, setHovered] = useState<Id1Control | null>(null);
  const [focused, setFocused] = useState<Id1Control | null>(null);
  const [pressed, setPressed] = useState<Id1Control | null>(null);
  const [notice, setNotice] = useState<Id1Notice | null>(null);
  const pressedAtRef = useRef(0);
  const releaseTimerRef = useRef<number | undefined>(undefined);
  const noticeTimerRef = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      window.clearTimeout(releaseTimerRef.current);
      window.clearTimeout(noticeTimerRef.current);
    },
    []
  );

  const active = hovered ?? focused;
  const readout = getId1Readout(active, notice, content);

  // Skip OLED scan-in on initial mount; animate every subsequent readout change.
  const prevReadoutRef = useRef(readout);
  const hasReadoutChangedRef = useRef<boolean>(false);
  if (readout !== prevReadoutRef.current) {
    prevReadoutRef.current = readout;
    hasReadoutChangedRef.current = true;
  }

  const press = useCallback((control: Id1Control) => {
    window.clearTimeout(releaseTimerRef.current);
    pressedAtRef.current = performance.now();
    setPressed(control);
  }, []);

  // A press shows for at least ID1_MIN_PRESS_MS, however quick the tap.
  const release = useCallback(() => {
    window.clearTimeout(releaseTimerRef.current);
    const left = ID1_MIN_PRESS_MS - (performance.now() - pressedAtRef.current);
    if (left <= 0) {
      setPressed(null);
      return;
    }
    releaseTimerRef.current = window.setTimeout(() => setPressed(null), left);
  }, []);

  const copyAddress = useCallback(() => {
    window.clearTimeout(noticeTimerRef.current);
    const show = (next: Id1Notice) => {
      setNotice(next);
      noticeTimerRef.current = window.setTimeout(
        () => setNotice(null),
        ID1_COPIED_MS
      );
    };
    const write = navigator.clipboard?.writeText(content.email);
    if (!write) {
      show("failed");
      track(AnalyticsEvents.EMAIL_COPY, { success: false });
      return;
    }
    show("copied");
    write.then(
      () => track(AnalyticsEvents.EMAIL_COPY, { success: true }),
      () => {
        show("failed");
        track(AnalyticsEvents.EMAIL_COPY, { success: false });
      }
    );
  }, [content.email]);

  const controlProps = (control: Id1Control) => ({
    "data-id1-control": control,
    onBlur: () =>
      setFocused((current) => (current === control ? null : current)),
    // Keyboard activation has no pointer press; show a short one.
    onClick: (event: MouseEvent) => {
      if (event.detail === 0) {
        press(control);
        release();
      }
      if (control === "copy" || control === "screen") {
        copyAddress();
        return;
      }
      if (control === "mail") {
        track(AnalyticsEvents.EMAIL_OPEN, { method: "mailto" });
      } else {
        track(AnalyticsEvents.SOCIAL_LINK_CLICK, { platform: control });
      }
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (isFocusVisible(event)) {
        setFocused(control);
      }
    },
    onPointerCancel: release,
    onPointerDown: (event: { button: number }) => {
      if (event.button === 0) {
        press(control);
      }
    },
    onPointerEnter: () => {
      setHovered(control);
    },
    onPointerLeave: () => {
      setHovered((current) => (current === control ? null : current));
      if (pressed === control) {
        release();
      }
    },
    onPointerUp: release,
  });

  return {
    active,
    controlProps,
    hasReadoutChanged: hasReadoutChangedRef.current,
    notice,
    pressed,
    readout,
  };
}
