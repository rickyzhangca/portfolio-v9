import { useEffect, useRef, useState } from "react";
import type { FunProjectItem, FunProjectKeycap } from "@/cards/registry";
import {
  applyKeycapPress,
  createKeycapPressState,
  stepKeycapPress,
} from "@/lib/keycap-press";
import type { IconLiftEffect } from "@/lib/magnetic-lift";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import type { KeycapFrame } from "./keycaps-renderer";
import { runLitSurface } from "./lit-surface";

/** Marks the DOM icon each keycap stands in for; the lit caps measure it. */
const KEYCAP_ATTRIBUTE = "data-keycap";

interface LitKeycapsProps {
  /** The icons, in the order the DOM lays them out. */
  items: readonly FunProjectItem[];
  /** How the pointer lifts each icon, by index; y is negative, up. */
  lifts: ReadonlyMap<number, IconLiftEffect>;
  /** Loads the caps by title; the lit caps draw once every icon has one. */
  loadCaps: () => Promise<Readonly<Record<string, FunProjectKeycap>>>;
  onReady: () => void;
  /**
   * How far icon `index` has popped onto the card, read every frame: the
   * caps grow in with the icons, so a card that rises lit never shows the
   * pictures first. Absent, every cap is in place.
   */
  popAt?: (index: number) => number;
  /** Index of the keycap currently held down by the pointer, if any. */
  pressedIndex?: number | null;
  /** When true (e.g. desk hidden behind Sky), snap lift/press cleanly to rest so caps never drop on return. */
  resetToRest?: boolean;
}

/**
 * Room around the caps for their shadows, in local px: a lifted cap's
 * shadow runs up to 1.6 times its height and blurs past that (3.8 times in
 * Nocturne, which outruns it: the shader fades each cap's shadow out along
 * its outline before the edge, `SHADOW_EDGE_FADE` in keycaps-shader.wgsl).
 */
const SHADOW_MARGIN = 96;
/**
 * A cap's shape as shares of its width: its corners (the icons' artwork has
 * 80 px corners on 288 px tops), its thickness, which stands taller than the
 * pictures' walls, and the radii its top rolls over and its foot tucks under
 * with.
 */
const CORNER_SHARE = 80 / 288;
const THICKNESS_SHARE = 0.22;
const ROLL_SHARE = 0.15;
const FOOT_SHARE = 0.05;
/** How quickly a cap follows the pointer's lift, per second. */
const LIFT_RATE = 20;

type Rect = KeycapFrame["top"];

interface CapLayout {
  thickness: number;
  top: Rect;
}

const ease = (value: number, target: number, rate: number, elapsed: number) =>
  value + (target - value) * (1 - Math.exp(-elapsed * rate));

/** Below this a popping cap is not drawn at all. */
const MIN_POP = 0.01;

const fullyPopped = () => 1;

// A cap grown in by `scale` around the middle of its footprint.
const scaleCap = ({ thickness, top }: CapLayout, scale: number) => {
  const [x, y, width] = top;
  const centerX = x + width / 2;
  const centerY = y + thickness + width / 2;
  const size = width * scale;
  return {
    thickness: thickness * scale,
    top: [
      centerX - size / 2,
      centerY - size / 2 - thickness * scale,
      size,
      size,
    ] as const,
  };
};

// "#rrggbb" to sRGB channels from 0 to 1.
const hexToRgb = (hex: string) => {
  const channel = (start: number) =>
    Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)] as const;
};

// An icon's box in the card, ignoring transforms (its lift).
const offsetIn = (element: HTMLElement, root: HTMLElement) => {
  let x = 0;
  let y = 0;
  let current: HTMLElement | null = element;
  while (current && current !== root) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return [x, y, element.offsetWidth, element.offsetHeight] as const;
};

// Each picture is a square top over its front wall. The cap stands on the
// same spot of the desk, its foot where the picture's ends, and rises above
// the picture by as much as it is thicker.
const measureCaps = (root: HTMLElement): CapLayout[] | null => {
  const icons = [
    ...root.querySelectorAll<HTMLElement>(`[${KEYCAP_ATTRIBUTE}]`),
  ].map((icon) => offsetIn(icon, root));
  // Until every picture has loaded, its box has no height to measure.
  if (
    icons.length === 0 ||
    icons.some(([, , width, height]) => height <= width)
  ) {
    return null;
  }
  return icons.map(([x, y, width, height]) => {
    const thickness = width * THICKNESS_SHARE;
    return {
      thickness,
      top: [x, y + height - width - thickness, width, width] as const,
    };
  });
};

/**
 * Draws the fun-project icons with WebGPU as plastic keycaps printed with
 * their icons, catching the lamp and shading the desk and each other as the
 * pointer lifts them. The DOM icons stay for layout, clicks and alt text.
 */
export const LitKeycaps = ({
  items,
  lifts,
  loadCaps,
  onReady,
  popAt = fullyPopped,
  pressedIndex = null,
  resetToRest = false,
}: LitKeycapsProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);
  const [caps, setCaps] = useState<readonly FunProjectKeycap[] | null>(null);
  const [isReady, setReady] = useState(false);
  // Read every frame by the drawing loop.
  const liftsRef = useRef(lifts);
  const popAtRef = useRef(popAt);
  const pressedIndexRef = useRef<number | null>(pressedIndex);
  const resetPendingRef = useRef<boolean>(false);
  const renderRestNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    liftsRef.current = lifts;
    wakeLamp();
  }, [lifts]);

  useEffect(() => {
    popAtRef.current = popAt;
    wakeLamp();
  }, [popAt]);

  useEffect(() => {
    pressedIndexRef.current = pressedIndex;
    wakeLamp();
  }, [pressedIndex]);

  useEffect(() => {
    if (resetToRest) {
      resetPendingRef.current = true;
      renderRestNowRef.current?.();
    }
  }, [resetToRest]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let isCurrent = true;
    loadCaps()
      .then((table) => {
        const found = items.map((item) => table[item.title]);
        // An icon without a cap keeps every icon's picture.
        if (
          isCurrent &&
          found.every((cap): cap is FunProjectKeycap => cap !== undefined)
        ) {
          setCaps(found);
        }
      })
      .catch((error: unknown) => {
        console.warn("Keycaps unavailable", error);
      });
    return () => {
      isCurrent = false;
    };
  }, [items, loadCaps]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(caps && canvas && element)) {
      return;
    }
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
              caps: current.flatMap((cap, index) => {
                const material = materials[index];
                const scale = pops[index] ?? 1;
                if (!material) {
                  return [];
                }
                const scaled = scaleCap(cap, scale);
                const pressTravel = pressStates[index]?.travel ?? 0;
                const pressed = applyKeycapPress(
                  scaled.top[1],
                  scaled.thickness,
                  (travel[index] ?? 0) * scale,
                  scale,
                  pressTravel
                );
                return [
                  {
                    ...material,
                    lift: pressed.lift,
                    press: pressed.press,
                    scale,
                    thickness: pressed.thickness,
                    top: [
                      scaled.top[0],
                      pressed.topY,
                      scaled.top[2],
                      scaled.top[3],
                    ] as const,
                  },
                ];
              }),
              cornerRadius: size * CORNER_SHARE,
              foot: size * FOOT_SHARE,
              height,
              intensity,
              light,
              margin: SHADOW_MARGIN,
              pixelHeight: Math.round(
                (height + SHADOW_MARGIN * 2) * pixelScale
              ),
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
  }, [caps]);

  return (
    <canvas
      className="pointer-events-none absolute transition-opacity duration-300"
      ref={canvasRef}
      style={{
        height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
        left: -SHADOW_MARGIN,
        opacity: isReady ? 1 : 0,
        top: -SHADOW_MARGIN,
        width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
