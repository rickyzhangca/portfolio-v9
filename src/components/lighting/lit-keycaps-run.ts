import { createKeycapPressState, stepKeycapPress } from "@/lib/keycap-press";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import {
  CORNER_SHARE,
  ease,
  FOOT_SHARE,
  hexToRgb,
  KEYCAP_ATTRIBUTE,
  LIFT_RATE,
  measureCaps,
  MIN_POP,
  ROLL_SHARE,
  SHADOW_MARGIN,
} from "./lit-keycaps-layout";
import { buildCapFrames } from "./lit-keycaps-frames";
import type { KeycapRunInput } from "./lit-keycaps-types";
import { runLitSurface } from "./lit-surface";

/** Starts the lit keycaps for a loaded set of caps and returns the teardown. */
export const startLitKeycaps = ({
  canvas,
  caps,
  element,
  liftsRef,
  onReadyRef,
  popAtRef,
  pressedIndexRef,
  renderRestNowRef,
  resetPendingRef,
  setReady,
}: KeycapRunInput) => {
  const materials = caps.map((cap) => ({
    far: hexToRgb(cap.body[0]),
    near: hexToRgb(cap.body[1]),
  }));
  const liftAt = (index: number) => -(liftsRef.current.get(index)?.y ?? 0);
  const travel = caps.map((_, index) => liftAt(index));
  const pressStates = caps.map(() => createKeycapPressState());
  const popAtIndex = (index: number) => {
    const pop = popAtRef.current(index);
    return pop < MIN_POP ? 0 : pop;
  };
  const pops = caps.map((_, index) => popAtIndex(index));
  let allPopped = pops.length > 0 && pops.every((value) => value >= 0.999);
  let layout = measureCaps(element);
  let layoutVersion = 0;
  let stop: (() => void) | null = null;

  const unregisterCaster = registerDeskCaster(element, () => {
    const capThickness = layout?.[0]?.thickness ?? 14;
    // Individual per-cap shadows are rendered directly by `keycaps-shader.wgsl`
    // in both Desk Lamp and Nocturne modes. Never hand the rectangular 5x2 grid
    // container to DeskShadowPlane (its empty 10th cell would cast a grey box).
    return {
      bottomZ: 0,
      depth: 0.75,
      glass: false,
      planeOwned: false,
      radius: 14,
      restZ: capThickness,
      shape: "box",
      topZ: capThickness,
    };
  });

  const start = () => {
    if (stop || !layout) {
      return;
    }
    stop = runLitSurface({
      attach: async (signal) => {
        const { attachKeycaps } = await import("./keycaps-renderer");
        return attachKeycaps(
          canvas,
          caps.map((cap) => cap.glyph),
          signal
        );
      },
      draw: (surface, drawArgs) => {
        const {
          height,
          intensity,
          light,
          pixelScale,
          rig,
          shadows = [],
          width,
        } = drawArgs;
        const renderCurrent = () => {
          const current = layout ?? [];
          const size = current[0]?.top[2] ?? 0;
          surface.render({
            caps: buildCapFrames(current, materials, pops, travel, pressStates),
            cornerRadius: size * CORNER_SHARE,
            foot: size * FOOT_SHARE,
            height,
            intensity,
            light,
            margin: SHADOW_MARGIN,
            pixelHeight: Math.round((height + SHADOW_MARGIN * 2) * pixelScale),
            pixelWidth: Math.round((width + SHADOW_MARGIN * 2) * pixelScale),
            rig,
            roll: size * ROLL_SHARE,
            shadows,
            width,
          });
        };
        renderRestNowRef.current = () => {
          for (let i = 0; i < travel.length; i += 1) {
            travel[i] = 0;
            pressStates[i] = createKeycapPressState();
          }
          renderCurrent();
        };
        renderCurrent();
      },
      element,
      label: "Keycap lighting",
      onReady: () => {
        setReady(true);
        onReadyRef.current();
      },
      overhang: SHADOW_MARGIN,
      receiverHeight: () => layout?.[0]?.thickness ?? 14,
      step: (elapsed) => {
        const snapRest = resetPendingRef.current;
        if (snapRest) {
          resetPendingRef.current = false;
        }
        const activePressed = snapRest ? null : pressedIndexRef.current;
        let anyPressAnimating = false;
        let everyPopLanded = pops.length > 0;
        const pressValues: number[] = [];
        for (const [index, value] of travel.entries()) {
          travel[index] = snapRest
            ? 0
            : ease(value, liftAt(index), LIFT_RATE, elapsed);
          const pop = allPopped ? 1 : popAtIndex(index);
          pops[index] = pop;
          if (pop < 0.999) {
            everyPopLanded = false;
          }
          const currentPress = snapRest
            ? createKeycapPressState()
            : (pressStates[index] ?? createKeycapPressState());
          const nextPress = snapRest
            ? currentPress
            : stepKeycapPress(currentPress, activePressed === index, elapsed);
          pressStates[index] = nextPress;
          pressValues.push(nextPress.travel);
          if (!nextPress.settled) {
            anyPressAnimating = true;
          }
        }
        if (everyPopLanded) {
          allPopped = true;
        }
        if (anyPressAnimating) {
          wakeLamp();
        }
        return [...travel, ...pops, ...pressValues, layoutVersion];
      },
    });
  };

  // Pictures that load late, or the card's width changing, move the caps.
  const resize = new ResizeObserver(() => {
    const measured = measureCaps(element);
    if (measured) {
      layout = measured;
      layoutVersion += 1;
      wakeLamp();
      start();
    }
  });
  for (const icon of element.querySelectorAll(`[${KEYCAP_ATTRIBUTE}]`)) {
    resize.observe(icon);
  }
  start();

  return () => {
    renderRestNowRef.current = null;
    unregisterCaster();
    resize.disconnect();
    stop?.();
  };
};
