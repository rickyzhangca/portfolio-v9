import { lazy, type RefObject, Suspense, useMemo } from "react";
import type { TimecarCardContent } from "@/cards/registry";
import type { CarGlow } from "@/components/lighting/car-glow";
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import { tw } from "@/lib/utils";

// Loaded only when WebGPU lighting is active, outside the first view's JS.
const LitCar = lazy(() =>
  import("@/components/lighting/lit-car").then((module) => ({
    default: module.LitCar,
  }))
);

interface TimecarBodyProps {
  bodyRef: RefObject<HTMLDivElement | null>;
  content: TimecarCardContent;
  glow: CarGlow;
  height: number;
  isDomHidden: boolean;
  isLampOn: boolean;
  onLitFail: () => void;
  onLitReady: () => void;
  parked: boolean;
  width: number;
}

export const TimecarBody = ({
  bodyRef,
  content,
  glow,
  height,
  isDomHidden,
  isLampOn,
  onLitFail,
  onLitReady,
  parked,
  width,
}: TimecarBodyProps) => {
  const maps = useMemo(
    () => ({
      normal: content.normalMap,
      photo: content.image,
      prt: content.prtMap,
      surface: content.surfaceMap,
    }),
    [content.image, content.normalMap, content.prtMap, content.surfaceMap]
  );
  return (
    <div className="relative h-full w-full" ref={bodyRef}>
      <img
        alt=""
        className={tw(
          "pointer-events-none h-full w-full select-none",
          isDomHidden && "opacity-0"
        )}
        decoding="async"
        draggable={false}
        height={height}
        sizes={`${width}px`}
        src={content.image}
        srcSet={`${content.image2x} ${width * 2}w, ${content.image} ${width * 3}w`}
        width={width}
      />
      {isLampOn ? (
        <Suspense fallback={<HoldFirstView />}>
          <LitCar
            glow={glow}
            maps={maps}
            onFail={onLitFail}
            onReady={onLitReady}
            parked={parked}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
