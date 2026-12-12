import { applyKeycapPress, type KeycapPressState } from "@/lib/keycap-press";
import { type CapLayout, scaleCap } from "./lit-keycaps-layout";

interface CapMaterial {
  far: readonly [number, number, number];
  near: readonly [number, number, number];
}

/** The frames the keycap surface draws for the caps as they stand now. */
export const buildCapFrames = (
  current: readonly CapLayout[],
  materials: readonly CapMaterial[],
  pops: readonly number[],
  travel: readonly number[],
  pressStates: readonly KeycapPressState[]
) =>
  current.flatMap((cap, index) => {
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
  });
