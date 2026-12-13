import type { FocusEvent, PointerEvent, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDockMagnification, getMossDockSlot } from "@/lib/moss-dock";
import {
  getMossDockWidth,
  MOSS_DOCK_GAP,
  MOSS_DOCK_ICON,
  MOSS_DOCK_PAD,
} from "@/lib/moss-screen-layout";
import { prefersReducedMotion } from "./moss-world-environment";

/** Per-second easing: near 1:1 tracking (~26ms), a softer settle (~45ms). */
const TRACK_RATE = 38;
const SETTLE_RATE = 22;
const SETTLED = 0.0005;
/** Gap between a label's tip and the top of its icon. */
const LABEL_GAP = 6;

const itemIndex = (target: EventTarget | null): number | null => {
  const item =
    target instanceof Element
      ? target.closest<HTMLElement>("[data-moss-dock-item]")
      : null;
  return item ? Number(item.dataset.mossDockItem) : null;
};

/**
 * Grows the dock's icons around a mouse pointer, pushing their neighbours
 * apart so the dock widens, as macOS's does, and names the icon under the
 * pointer (or keyboard focus) in a label above it. Distances are taken from
 * the icons' resting places, so the growth never chases itself. Sizes go
 * straight to the buttons each frame and `onLayoutChange` re-measures the
 * glass under them.
 */
export const useDockMagnify = (
  dockRef: RefObject<HTMLElement | null>,
  count: number,
  onLayoutChange?: () => void
) => {
  const labelRef = useRef<HTMLDivElement | null>(null);
  // The last name stays in the label while it fades out.
  const [label, setLabel] = useState<{ index: number | null; shown: boolean }>({
    index: null,
    shown: false,
  });
  const labelAt = useRef<number | null>(null);
  const pointerX = useRef<number | null>(null);
  const restLeft = useRef(0);
  const scales = useRef<number[]>([]);
  const frame = useRef<number | null>(null);
  const lastTime = useRef<number | null>(null);
  const onLayout = useRef(onLayoutChange);
  onLayout.current = onLayoutChange;

  const placeLabel = useCallback((buttons: NodeListOf<HTMLElement>) => {
    const bubble = labelRef.current;
    const button = labelAt.current === null ? null : buttons[labelAt.current];
    if (!(bubble && button)) {
      return;
    }
    const x = button.offsetLeft + button.offsetWidth / 2;
    const y = button.offsetTop - LABEL_GAP;
    bubble.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) translate(-50%, -100%)`;
  }, []);

  const step = useCallback(
    (now: number) => {
      frame.current = null;
      const dock = dockRef.current;
      if (!dock) {
        return;
      }
      const dt = Math.min(0.05, (now - (lastTime.current ?? now)) / 1000);
      lastTime.current = now;
      const x = pointerX.current;
      const rate = x === null ? SETTLE_RATE : TRACK_RATE;
      const ease = 1 - Math.exp(-rate * Math.max(dt, 1 / 120));
      const buttons = dock.querySelectorAll<HTMLElement>(
        "[data-moss-dock-item]"
      );
      let moving = false;
      buttons.forEach((button, index) => {
        const center =
          restLeft.current +
          MOSS_DOCK_PAD +
          index * (MOSS_DOCK_ICON + MOSS_DOCK_GAP) +
          MOSS_DOCK_ICON / 2;
        const target =
          x === null ? 1 : getDockMagnification(Math.abs(x - center));
        const current = scales.current[index] ?? 1;
        const next =
          Math.abs(target - current) < SETTLED
            ? target
            : current + (target - current) * ease;
        moving ||= next !== target;
        scales.current[index] = next;
        const slot = getMossDockSlot(next);
        button.style.width = `${slot.width.toFixed(2)}px`;
        button.style.height = `${slot.height.toFixed(2)}px`;
        button.style.paddingInline = `${slot.paddingInline.toFixed(2)}px`;
      });
      placeLabel(buttons);
      onLayout.current?.();
      if (moving) {
        frame.current = requestAnimationFrame(step);
      } else {
        lastTime.current = null;
      }
    },
    [dockRef, placeLabel]
  );

  const wake = useCallback(() => {
    if (frame.current === null) {
      frame.current = requestAnimationFrame(step);
    }
  }, [step]);

  const showLabel = useCallback(
    (index: number | null) => {
      if (labelAt.current !== index) {
        labelAt.current = index;
        setLabel((was) => ({
          index: index ?? was.index,
          shown: index !== null,
        }));
        wake();
      }
    },
    [wake]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const dock = dockRef.current;
      if (event.pointerType !== "mouse" || !dock) {
        return;
      }
      showLabel(itemIndex(event.target));
      if (prefersReducedMotion()) {
        return;
      }
      if (pointerX.current === null) {
        // The row stays centred, so a dock grown by Δ starts Δ/2 further left.
        const rect = dock.getBoundingClientRect();
        restLeft.current =
          rect.left + (rect.width - getMossDockWidth(count)) / 2;
      }
      pointerX.current = event.clientX;
      wake();
    },
    [count, dockRef, showLabel, wake]
  );

  const onPointerLeave = useCallback(() => {
    showLabel(null);
    if (pointerX.current !== null) {
      pointerX.current = null;
      wake();
    }
  }, [showLabel, wake]);

  const onFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (event.target.matches(":focus-visible")) {
        showLabel(itemIndex(event.target));
      }
    },
    [showLabel]
  );
  const onBlur = useCallback(() => {
    if (pointerX.current === null) {
      showLabel(null);
    }
  }, [showLabel]);

  useEffect(
    () => () => {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
      }
    },
    []
  );

  return {
    handlers: { onBlur, onFocus, onPointerLeave, onPointerMove },
    label,
    labelRef,
  };
};
