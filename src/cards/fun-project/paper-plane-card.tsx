"use no memo";

import { Suspense, useId } from "react";
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import {
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "@/lib/origami-plane";
import { usePaperPlaneCore } from "./paper-plane-core";
import { getDomBodyAnimate, getDomShadowAnimate } from "./paper-plane-dom-pose";
import { usePaperPlaneFlight } from "./paper-plane-flight";
import { usePaperPlaneLaunch } from "./paper-plane-launch";
import { LitPaperPlane, PlaneFlightOverlay } from "./paper-plane-lazy";
import { usePaperPlanePointer } from "./paper-plane-pointer";
import {
  FALLBACK_SHAPES,
  PLANE_NUDGE_X,
  PLANE_NUDGE_Y,
} from "./paper-plane-shapes";
import { PaperPlaneBody, PaperPlaneShadow } from "./paper-plane-svg";

interface PaperPlaneCardProps {
  /** Current canvas zoom scale so full-viewport flight matches the desk 1:1. */
  canvasScale?: number;
  /** Incremented by FunProjectGroup each time the user clicks to take off. */
  launchTick?: number;
  onMeasure?: (height: number) => void;
  onWarmProjects?: () => void;
  /** Optional responsive card size (narrows cleanly on compact phone screens). */
  size?: { height?: number; width?: number };
}

export const PaperPlaneCard = ({
  canvasScale = 1,
  launchTick = 0,
  onMeasure,
  onWarmProjects,
  size,
}: PaperPlaneCardProps) => {
  const core = usePaperPlaneCore(launchTick, onMeasure);
  const {
    away,
    flight,
    handleLitReady,
    handleLitSettledOnDesk,
    hovered,
    interactionRef,
    isLampOn,
    isLit,
    overlayRootRef,
    planeRef,
    pressed,
    ref,
    variant,
    wakeSignal,
  } = core;
  usePaperPlaneLaunch(core, launchTick);
  const { handleFlightAttached, handleFlightComplete } =
    usePaperPlaneFlight(core);
  const { handlePointerDown, handlePointerEnter, handlePointerLeave } =
    usePaperPlanePointer(core, onWarmProjects);
  const shape = FALLBACK_SHAPES[variant];

  const id = useId();
  const upperGridId = `${id}-upper-grid`;
  const lowerGridId = `${id}-lower-grid`;
  const upperClipId = `${id}-upper-clip`;
  const lowerClipId = `${id}-lower-clip`;
  const upperTopClipId = `${id}-upper-top-clip`;
  const upperBaseFillId = `${id}-upper-base`;
  const upperTopFillId = `${id}-upper-top`;
  const lowerBaseFillId = `${id}-lower-base`;
  const lowerTopFillId = `${id}-lower-top`;
  const shadowBlurId = `${id}-shadow-blur`;

  const ids = {
    lowerBaseFillId,
    lowerClipId,
    lowerGridId,
    lowerTopFillId,
    shadowBlurId,
    upperBaseFillId,
    upperClipId,
    upperGridId,
    upperTopClipId,
    upperTopFillId,
  };

  const domElevated = hovered && !away;

  const domBodyAnimate = getDomBodyAnimate(isLit, away, domElevated, pressed);
  const domShadowAnimate = getDomShadowAnimate(
    isLit,
    away,
    domElevated,
    pressed
  );

  const fitScale =
    size?.width && size.width < PLANE_WIDTH ? size.width / PLANE_WIDTH : 1;
  const outerW = Math.round(PLANE_WIDTH * fitScale);
  const outerH = Math.round(PLANE_HEIGHT * fitScale);

  return (
    <div
      className="relative"
      ref={ref}
      style={{
        height: outerH,
        transform: `translate(${PLANE_NUDGE_X}px, ${PLANE_NUDGE_Y}px)`,
        width: outerW,
      }}
    >
      <div
        className="origin-top-left"
        style={{
          height: PLANE_HEIGHT,
          transform: fitScale === 1 ? undefined : `scale(${fitScale})`,
          width: PLANE_WIDTH,
        }}
      >
        <div
          className="relative origin-center"
          data-paper-plane=""
          onPointerDown={handlePointerDown}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          ref={planeRef}
          style={{
            height: PLANE_HEIGHT,
            perspective: 1000,
            transform: `rotate(${PLANE_REST_ROTATE_DEG}deg)`,
            width: PLANE_WIDTH,
          }}
        >
          {/* Expanded hover cushion while levitating so chasing the rising nose
            with the cursor never accidentally triggers pointerleave jitter. */}
          {hovered && !away ? (
            <div
              aria-hidden="true"
              className="absolute -inset-x-5 -top-10 -bottom-3"
            />
          ) : null}

          <PaperPlaneShadow
            animate={domShadowAnimate}
            elevated={domElevated}
            shadowBlurId={shadowBlurId}
            shape={shape}
          />

          <PaperPlaneBody
            animate={domBodyAnimate}
            away={away}
            ids={ids}
            isLit={isLit}
            shape={shape}
          />

          {isLampOn ? (
            <Suspense fallback={<HoldFirstView />}>
              <LitPaperPlane
                interactionRef={interactionRef}
                onReady={handleLitReady}
                onSettledOnDesk={handleLitSettledOnDesk}
                variant={variant}
                wakeSignal={wakeSignal}
              />
            </Suspense>
          ) : null}

          {flight === null ? null : (
            <Suspense fallback={null}>
              <PlaneFlightOverlay
                initialPose={flight.initialPose}
                key={flight.id}
                mode={flight.mode}
                onAttached={handleFlightAttached}
                onComplete={handleFlightComplete}
                originRef={planeRef}
                overlayRootRef={overlayRootRef}
                scale={canvasScale * fitScale}
                startPoint={flight.startPoint}
                useGpu={isLampOn}
                variant={variant}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};

PaperPlaneCard.displayName = "PaperPlaneCard";
